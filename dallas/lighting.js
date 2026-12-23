import * as T from 'three'
import {createClouds} from './clouds.js'
import {createLamps} from './lamps.js'
import {glsl} from './daytime.js'

const {sin,cos,PI,max,min}=Math

/**
 * Sun, sky and haze: the sun direction and sky rotation, the skates' material finish,
 * fog and the sky dome, the sun light and the separate skate shadow map. Everything
 * is added to the given scene; the returned values are what the loop and the
 * park materials need.
 */
export function createLighting({scene,renderer,qualityLevel,params,camA,camB,sky,feetA,feetB,kit,skateFinish,shadeRecesses,facadeMap,facadeNormal,repeat,day}){
 // The photograph and the specular environment turn together (dallas/daytime.js), so
 // highlights and shadows point at the same sun.
 const {sunDir,skyRotation}=day
 renderer.toneMappingExposure=day.exposure
 const skyLookup=new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(skyRotation)).transpose()
 // The directional light supplies the direct solar radiance. Keep the sky and
 // cloud contrast in the reflection map without counting the sun twice.
 const rgb=sky.image.data,limit=T.DataUtils.toHalfFloat(18)
 for(let i=0;i<rgb.length;i+=4){
  const peak=max(rgb[i],rgb[i+1],rgb[i+2])
  if(peak<=limit)continue
  const scale=18/T.DataUtils.fromHalfFloat(peak)
  for(let j=i;j<i+3;j++)rgb[j]=T.DataUtils.toHalfFloat(T.DataUtils.fromHalfFloat(rgb[j])*scale)
 }
 scene.environment=sky
 scene.environmentIntensity=day.environment
 scene.environmentRotation.setFromQuaternion(skyRotation)
 // loadSkates shares materials across both feet. Give each side and wheel its
 // own uniforms, reusing the matching material in the two comparison views.
 // Timed screenshots stay reproducible. Live sessions get a fresh pair.
 {
  let state=params.has('t')?31571:1+Math.floor(Math.random()*2147483646)
  const random=()=>(state=state*16807%2147483647)/2147483647
  for(const side of [0,1]){
   const finishes=new Map()
   for(const foot of [feetA[side],feetB[side]]){
    let wheel=0
    function finish(source){
     if(!Object.hasOwn(kit,source.name))return source
     const key=source.name==='Wheel_Urethane'?'tread'+wheel++:source.name
     if(finishes.has(key))return finishes.get(key)
     const m=source.clone(),[color,roughness]=kit[source.name]
     m.color.setHex(color)
     m.roughness=roughness
     m.envMap=sky
     m.envMapRotation.copy(scene.environmentRotation)
     m.envMapIntensity=.21*(day.environment/.18)
     skateFinish(m,random)
     shadeRecesses(m)
     finishes.set(key,m)
     return m
    }
    foot.traverse(mesh=>{
     if(mesh.isMesh)mesh.material=Array.isArray(mesh.material)?mesh.material.map(finish):finish(mesh.material)
    })
   }
  }
 }
 const windTime={value:0},sunVeil={value:1}
 const clouds=createClouds(windTime,params.get('clouds')==='0'?0:day.clouds)
 const HAZE=`
  const vec3 sunset=vec3(${sunDir.toArray().join(',')});
  vec3 hazeColor(vec3 d){
   float s=max(0.,dot(normalize(d.xz+1e-5),normalize(sunset.xz)));
   return mix(${glsl(day.haze[0])},${glsl(day.haze[1])},pow(s,5.))
     +${glsl(day.haze[2])}*pow(s,36.);
  }`
 scene.fog=new T.FogExp2(0xc78c85,day.fog)
 T.ShaderChunk.fog_pars_vertex='#ifdef USE_FOG\n varying float vFogDepth;varying vec3 vFogRay;\n#endif'
 T.ShaderChunk.fog_vertex='#ifdef USE_FOG\n vFogDepth=-mvPosition.z;vFogRay=mvPosition.xyz*mat3(viewMatrix);\n#endif'
 T.ShaderChunk.fog_pars_fragment='#ifdef USE_FOG\n uniform vec3 fogColor;uniform float fogDensity;varying float vFogDepth;varying vec3 vFogRay;'+HAZE+'\n#endif'
 // thinner with height (tower tops stay clearer than the ground haze), never fully opaque
 T.ShaderChunk.fog_fragment=`#ifdef USE_FOG
  float fogFactor=1.-exp(-fogDensity*max(length(vFogRay)-6.,0.));
  fogFactor*=.8-.45*smoothstep(5.,85.,cameraPosition.y+vFogRay.y);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeColor(vFogRay),fogFactor);
 #endif`
 // The sky without the disc of the sun, shared by the dome and the puddles.
 const skyLook={uniforms:{map:{value:sky},skyLookup:{value:skyLookup},cloudTime:windTime},glsl:`
    uniform sampler2D map;uniform mat3 skyLookup;uniform float cloudTime;
    ${HAZE}
    vec3 skyColor(vec3 d){
     // Carry the photographed clouds along with the wind, leaving the horizon and solar disc
     // fixed. Two copies half a cycle apart: each jumps back while it is invisible.
     float drift=smoothstep(.12,.48,d.y)*smoothstep(.06,.32,length(d-sunset));
     float cycle=fract(cloudTime/20.),other=fract(cycle+.5);
     vec3 wind=drift*(d.y+.25)*vec3(.03,0.,.08);
     vec3 radiance=mix(texture2D(map,equirectUv(skyLookup*normalize(d-wind*(other-.5)))).rgb,
      texture2D(map,equirectUv(skyLookup*normalize(d-wind*(cycle-.5)))).rgb,1.-abs(cycle*2.-1.));
     return mix(hazeColor(d),radiance*mix(${glsl(day.skyGain[0])},${glsl(day.skyGain[1])},smoothstep(.06,.32,d.y)),smoothstep(-.015,.12,d.y));
    }`}
 {
  const dome=new T.Mesh(new T.SphereGeometry(1,48,24),new T.ShaderMaterial({
   uniforms:{...skyLook.uniforms,sunVeil},
   vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;}',
   fragmentShader:`
    uniform float sunVeil;varying vec3 dir;
    #include <common>
    ${skyLook.glsl}
    void main(){
     vec3 d=normalize(dir);
     vec3 col=skyColor(d);
     float angle=length(d-sunset);
     float disc=1.-smoothstep(.005,.0075,angle);
     col+=sunVeil*${glsl(day.discColor.map(k=>k*day.disc))}*(.00024/(.00017+angle*angle)+disc*12.);
     gl_FragColor=vec4(col,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`,
   side:T.BackSide,depthWrite:false,fog:false
  }))
  dome.frustumCulled=false
  // Last of the opaque objects: only the visible part of the sky is shaded.
  dome.renderOrder=1
  scene.add(dome)
 }
 repeat(facadeMap,true);repeat(facadeNormal)
 facadeMap.repeat.set(.33,.33);facadeNormal.repeat.copy(facadeMap.repeat)

 // Raking light from the valley puts an amber rim on the dark skate shells.
 const sun=new T.DirectionalLight(day.sunColor,day.sunLight)
 sun.position.copy(sunDir).multiplyScalar(day.reach).add(new T.Vector3(6,2,0))
 sun.target.position.set(6,2,0)
 sun.castShadow=true
 Object.assign(sun.shadow.camera,{left:-24,right:24,top:22,bottom:-22,near:1,far:90})
 sun.shadow.mapSize.setScalar(min(renderer.capabilities.maxTextureSize,qualityLevel.shadow))
 sun.shadow.bias=-.0002
 sun.shadow.normalBias=.012
 sun.shadow.radius=2.1
 scene.add(sun,sun.target,new T.HemisphereLight(...day.hemisphere))
 // In the evening the street and park lamps light their surroundings.
 const lamps=day.lamps?createLamps(sun,[1,.68,.38]):null
 // Isolate the moving skates from the static park. Layer 3 is visible to
 // both player cameras and only the narrow shadow camera, never the park map.
 const skateMapSize=qualityLevel.detail||(qualityLevel.samples?1024:0)
 const detail=new T.DirectionalLight(day.sunColor,0)
 function followShadow(x,y,z){
  // No snapping here. Only the skates cast into this map, so its origin
  // must translate continuously with them, even for sub-texel motion.
  const centre=detail.target.position.set(x,y,z)
  detail.position.copy(centre).addScaledVector(sunDir,6)
 }
 function isolateSkates(feet){
  for(const foot of feet)foot.traverse(mesh=>{
   if(mesh.isMesh&&mesh.castShadow)mesh.layers.set(3)
  })
 }
 if(skateMapSize){
  camA.layers.enable(3);camB.layers.enable(3)
  sun.shadow.camera.layers.enable(2)
  detail.castShadow=true
  detail.shadow.camera.layers.set(3)
  Object.assign(detail.shadow.camera,{left:-1.6,right:1.6,top:1.6,bottom:-1.6,near:.1,far:16})
  detail.shadow.mapSize.setScalar(skateMapSize)
  detail.shadow.bias=-.00008
  detail.shadow.normalBias=.002
  detail.shadow.radius=1.2
  scene.add(detail,detail.target)
  // Both maps describe the same sun. Combine their visibility before the
  // BRDF, with no second light contribution or duplicate skate silhouette.
  const lights=T.ShaderChunk.lights_fragment_begin
  const dirShadow=lights.split('\n').find(line=>line.includes('getShadow( directionalShadowMap[ i ]'))
  if(!dirShadow)throw Error('Three.js directional lighting changed')
  T.ShaderChunk.lights_fragment_begin=lights.replace(dirShadow,line=>`
   #if UNROLLED_LOOP_INDEX == 0
    ${line}
    #if NUM_DIR_LIGHT_SHADOWS == 2
     directionalLightShadow=directionalLightShadows[1];
     ${line.replaceAll('[ i ]','[ 1 ]')}
    #endif
   #endif
  `)
 }

 // end skate shadow rig
 return {sunDir,skyLookup,skyLook,windTime,sunVeil,clouds,lamps,sun,skateMapSize,detail,followShadow,isolateSkates}
}
