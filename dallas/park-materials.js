import * as T from 'three'
import {getAbrasion} from '../materials.js'
import {streetAngle,streetX,streetZ} from './path.js'
import {addParallax,parallaxProfile} from './parallax.js'

const {sin,cos,PI,max,min,abs,sqrt}=Math

/**
 * The park's shared materials (concrete, walk, grass, asphalt, paint, fence, rail steel),
 * their world-space looks, the seeded random generator the painted strips share, and the
 * small geometry helpers used to build and merge the park meshes.
 */
export function createParkMaterials({scene,aniso,qualityLevel,canvasTexture,cement,road,turf,stepLight,lightFrom,wearField,railFinish,windTime,sun,repeat,ssrEnabled,roadRelief,parallax}){
 let seed=-1222723705 // independent starting point for the painted strips and tufts
 const rand=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
 const paintMap=canvasTexture(512,512,(g,w,h)=>{
  g.fillStyle='#c89121';g.fillRect(0,0,w,h)
  for(let i=0;i<9600;i++){g.fillStyle=rand()<.7?'#9c968c':'#c8bfa9';g.globalAlpha=.5+rand()*.5;g.fillRect(rand()*w,rand()*h,1+rand()**3*12,1+rand()*6)}
 })
 const concrete=new T.MeshStandardMaterial({...cement,normalScale:new T.Vector2(.76,.76),color:0xe6e7ea,roughness:1})
 const walk=new T.MeshStandardMaterial({...cement,normalScale:new T.Vector2(.62,.62),color:0xfffefa,roughness:1})
 const grass=new T.MeshLambertMaterial({...turf,normalScale:new T.Vector2(.28,.28)})
 const asphalt=new T.MeshStandardMaterial({...road,normalScale:new T.Vector2(.66,.66),color:0xcecdd2,roughness:1})
 // Lawn look, shared by the ground and the grass tufts: world-space colour patches
 // (lush / mown / dry) so both always match, plus a light wind sway on the tufts.

 // Bake broad, soft tree and planting shadows onto the lawn once. The same
 // world-space mask darkens the instanced grass outside the shadow camera too.
 const shadeMap=canvasTexture(1024,1024,(ctx,w,h)=>{
  ctx.fillStyle='white';ctx.fillRect(0,0,w,h)
 })
 shadeMap.colorSpace=T.NoColorSpace
 shadeMap.wrapS=shadeMap.wrapT=T.ClampToEdgeWrapping
 const shadeCtx=shadeMap.image.getContext('2d')
 function canopyShade(x,z,radius,opacity){
  const u=(x+32)*8,v=(64-z)*8,d=radius*8
  const fade=shadeCtx.createRadialGradient(u,v,0,u,v,d)
  fade.addColorStop(0,'rgba(0,0,0,'+opacity+')');fade.addColorStop(1,'rgba(0,0,0,0)')
  shadeCtx.fillStyle=fade;shadeCtx.fillRect(u-d,v-d,d*2,d*2)
 }
 // Each plant card has one set of triangles. Keep its assigned crown/ground
 // normal on both sides so the lighting doesn't invert as the camera passes.
 function plantNormals(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
   #include <normal_fragment_begin>
   normal*=faceDirection;
  `)
 }
 function grassLook(mat,sway){
  mat.onBeforeCompile=sh=>{
   if(sway)plantNormals(sh)
   sh.uniforms.windTime=windTime
   sh.uniforms.shadeMap={value:shadeMap}
   sh.uniforms.lawnPhoto={value:turf.map}
   sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWp;uniform float windTime;')
    .replace('#include <begin_vertex>',`#include <begin_vertex>
     vec4 wp4=vec4(transformed,1.);
     #ifdef USE_INSTANCING
      wp4=instanceMatrix*wp4;
     #endif
     vWp=(modelMatrix*wp4).xyz;
     ${sway?`
      float fade=1.-smoothstep(${(qualityLevel.range*.52).toFixed(1)},${qualityLevel.range}.,distance(cameraPosition,vWp));
      transformed.y*=fade;
      transformed.xz+=vec2(sin(windTime*1.6+vWp.x*.7+vWp.z*.5),cos(windTime*1.3+vWp.z*.8))*.03*uv.y*fade;
     `:''}`)
   sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 vWp;
    uniform sampler2D shadeMap,lawnPhoto;
    float gh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
     return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}`)
    .replace('#include <map_fragment>',`#include <map_fragment>
     vec2 p=vWp.xz;
     float macro=gn(p*.14)*.55+gn(p*.45)*.28+gn(p*2.7)*.17;
     float dry=smoothstep(.43,.71,macro+.12*(gn(p*.053+7.)-.5));
     float shade=texture2D(shadeMap,(p+vec2(32.,64.))/128.).r;

     // Keep cutouts and soil the same colour at grazing angles. Vary the
     // colour of the blades along their height and in irregular dry patches.
     float straw=smoothstep(.57,.82,macro+.16*(gn(p*1.35)-.5)+.1*(gn(p*7.)-.5));
     vec3 green=mix(vec3(.38,.62,.34),vec3(.76,.71,.43),dry);
     green=mix(green,vec3(.94,.8,.54),straw*.78);
     ${sway?`float tip=smoothstep(.04,.9,vMapUv.y);
     diffuseColor.rgb=texture2D(lawnPhoto,p*.5).rgb*green*mix(.65,1.18,tip)*(vec3(.87)+diffuseColor.rgb*.85);`:`
     vec2 uv2=mat2(.57,.48,-.48,.57)*vMapUv;
     vec3 second=texture2D(map,uv2).rgb;
     diffuseColor.rgb=mix(diffuseColor.rgb,second,.45*smoothstep(.15,.55,macro))*green;`}
     diffuseColor.rgb*=shade*(.69+.56*macro);`)
  }
  mat.customProgramCacheKey=()=>'grass'+sway
 }
 grassLook(grass,false)
 // Hard ground: world-space staining and worn, glossier patches that catch the low sun.
 const hardWear=wearField(min(4,aniso))
 function surfaceLook(mat,stain,gloss){
  mat.onBeforeCompile=sh=>{
   sh.uniforms.wearField=hardWear
   sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWp;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;')
   sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 vWp;
    uniform sampler2D wearField;
    float sh1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float sn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
     return mix(mix(sh1(i),sh1(i+vec2(1,0)),f.x),mix(sh1(i+vec2(0,1)),sh1(i+vec2(1,1)),f.x),f.y);}`)
    .replace('#include <map_fragment>',`#include <map_fragment>
     vec2 q=vWp.xz+vWp.y*vec2(.21,1.);
     float stainN=sn(q*.35)*.55+sn(q*1.7)*.3+sn(q*6.)*.15;
     // Different scales keep the rubber marks and cracks from repeating together.
     vec3 scars=texture2D(wearField,q*.107+vec2(.17,.26)).rgb;
     vec3 micro=texture2D(wearField,mat2(.18,.12,-.12,.18)*q).rgb;
     float scuff=(scars.g+micro.g*.48)*smoothstep(.18,.65,stainN);
     float split=max(scars.r,micro.r*.68)*smoothstep(.19,.52,stainN);
     float repair=0.;
     diffuseColor.rgb*=1.-min(.82,.66*split+.49*scuff);
     ${mat===walk?`
      // Pale poured concrete in the park, below the street sidewalk.
      diffuseColor.rgb*=mix(vec3(1.95,2.01,2.06),vec3(1.),smoothstep(.0,.4,vWp.y));
     `:''}
     ${mat===asphalt?`
      vec2 local=vWp.xz-vec2(${streetX},${streetZ});
      float across=dot(local,vec2(${sin(streetAngle)},${-cos(streetAngle)}));
      float edge=min(abs(across-2.75),abs(across-11.5));
      float grit=sn(vWp.xz*36.);
      repair=scars.b*smoothstep(.24,.57,stainN);
      diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(map,vMapUv*1.41+.34).rgb*vec3(.31,.32,.34),repair);
      float oil=smoothstep(.72,.87,sn(q*1.45)*.7+sn(q*6.)*.3)*(1.-smoothstep(.0,1.3,edge));
      diffuseColor.rgb*=1.-oil*.44;
      scuff+=oil*.93;
      float sediment=(1.-smoothstep(.0,.11+.46*stainN*grit,edge))*smoothstep(4.,5.,vWp.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.18,.13,.08)*(.24+grit),sediment*.52);
      float lane=abs(across-7.12);
      float tracks=1.-smoothstep(.0,.46,abs(abs(lane-2.18)-.83));
      diffuseColor.rgb*=1.-.15*tracks*smoothstep(4.,5.,vWp.y);
     `:''}
     ${mat===concrete?`
      float drip=sn(vWp.xz*vec2(23.,31.)+vWp.y*.34);
      float streak=smoothstep(.58,.92,drip)*(.3+.7*sn(q*2.));
      diffuseColor.rgb*=1.-streak*(1.-abs(normalize(cross(dFdx(vWp),dFdy(vWp))).y))*.6;
     `:''}
     diffuseColor.rgb*=1.+${stain.toFixed(3)}*(stainN-.62);`)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     roughnessFactor=clamp(roughnessFactor-.29*scuff+.12*split-.13*repair-${gloss.toFixed(3)}*smoothstep(.42,.75,sn(vWp.xz*.22+3.)*.7+sn(vWp.xz*1.3)*.3),.25,1.);`)
  }
  const profile=parallaxProfile(qualityLevel.name)
  if(mat===asphalt&&roadRelief&&profile){
   const look=mat.onBeforeCompile
   mat.onBeforeCompile=sh=>{look(sh);addParallax(sh,{relief:roadRelief,metres:3.3,enabled:parallax,profile})}
  }
  mat.customProgramCacheKey=()=>'surface'+stain+'/'+gloss
 }
 surfaceLook(asphalt,.68,.19)
 surfaceLook(walk,.65,.14)
 surfaceLook(concrete,.58,.11)
 // Chips expose the same stone underneath the paint as on the adjacent tread.
 const paint=new T.MeshStandardMaterial({...cement,normalScale:new T.Vector2(.58,.58),roughness:.9})
 paint.onBeforeCompile=sh=>{
  sh.uniforms.enamel={value:paintMap}
  sh.uniforms.wearField=hardWear
  sh.uniforms.abrasion={value:getAbrasion()}
  sh.fragmentShader='uniform sampler2D enamel,wearField,abrasion;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec3 enamelRGB=texture2D(enamel,vMapUv*2.5).rgb;
   float pits=texture2D(roughnessMap,vMapUv*1.7).r;
   vec2 wearUV=vMapUv*2.5;
   float fade=texture2D(abrasion,wearUV.yx*vec2(.25,.68)).r;
   float lossArea=texture2D(wearField,wearUV*.21+.4).b;
   float rub=texture2D(wearField,wearUV*.28).g;
   float coverage=smoothstep(.49,.85,pits-.85*enamelRGB.b+.61*(fade-.52)-.32*lossArea-.54*rub);
   enamelRGB*=mix(vec3(.66,.62,.56),vec3(1.05,1.,.86),smoothstep(.27,.58,fade));
   diffuseColor.rgb=mix(diffuseColor.rgb,enamelRGB*(.63+diffuseColor.g*1.7),coverage)*(1.-.31*rub);
  `)
 }
 const fence=new T.MeshStandardMaterial({color:0x60686e,metalness:.72,roughness:.48})
 // Painted steel with rust breaking through. `fixing` is the same paint for the base plates, bolts
 // and the feet of the posts, where water stands: its uv.y runs from 0 (rusty) to 1 (like the fence).
 function rustyPaint(mat,feet){
  mat.onBeforeCompile=sh=>{
   sh.uniforms.abrasion={value:getAbrasion()}
   sh.vertexShader='varying vec3 paintPoint;varying float footing;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec4 paintWorld=vec4(transformed,1.);
    #ifdef USE_BATCHING
     paintWorld=batchingMatrix*paintWorld;
    #endif
    paintPoint=(modelMatrix*paintWorld).xyz;
    footing=${feet?'1.-uv.y':'0.'};
   `)
   sh.fragmentShader='uniform sampler2D abrasion;varying vec3 paintPoint;varying float footing;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    float round1=paintPoint.x*.8+paintPoint.z;
    float patchy=texture2D(abrasion,vec2(round1*.83,paintPoint.y*.71)).r;
    float fine=texture2D(abrasion,vec2(paintPoint.y*4.3+paintPoint.x*2.9,round1*3.7)).r;
    float rot=patchy*.55+fine*.45+.34*footing;
    float rust=smoothstep(.66,.76,rot);
    float bare=smoothstep(.61,.66,rot)*(1.-rust);
    diffuseColor.rgb*=.86+.3*fine;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.33,.32),bare*.6);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.23,.082,.03),vec3(.1,.043,.024),fine),rust);
   `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor+.16*(fine-.5),.92,rust);
   `).replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    metalnessFactor*=1.-.9*rust;
   `)
  }
  mat.customProgramCacheKey=()=>'rustyPaint'+feet
 }
 const fixing=fence.clone()
 rustyPaint(fence,false);rustyPaint(fixing,true)
 const railSteel=railFinish()
 lightFrom(railSteel,stepLight,1.08)
 lightFrom(fence,stepLight,.82);lightFrom(fixing,stepLight,.82)
 // Extend railFinish's longitudinal coordinate across consecutive instances.
 // The two rails run monotonically along X, with matching local cross sections.
 const finishTube=railSteel.onBeforeCompile
 // Two sole segments in world space, updated per view for split-screen playback.
 const soleEnds={value:Array.from({length:4},()=>new T.Vector3())}
 function updateRailContact(feet){
  for(let i=0;i<2;i++){
   const foot=feet[i]
   foot.updateWorldMatrix(true,false)
   soleEnds.value[2*i].set(-.108,.066,0).applyMatrix4(foot.matrixWorld)
   soleEnds.value[2*i+1].set(.108,.066,0).applyMatrix4(foot.matrixWorld)
  }
 }
 railSteel.onBeforeCompile=shader=>{
  finishTube(shader)
  shader.uniforms.soleEnds=soleEnds
  shader.uniforms.liveReflection=ssrEnabled
  shader.vertexShader='varying vec3 railWorld;\n'+shader.vertexShader.replace('localRail=position;',`
   localRail=position;
   vec4 railPoint=vec4(position,1.);
   #ifdef USE_INSTANCING
    railPoint=instanceMatrix*railPoint;
    localRail.y=railPoint.x;
   #endif
   railWorld=(modelMatrix*railPoint).xyz;
  `)
  shader.fragmentShader=`
   varying vec3 railWorld;
   uniform vec3 soleEnds[4];
   uniform bool liveReflection;
   float soleDistance(vec3 a,vec3 b){
    vec3 axis=b-a, p=railWorld-a;
    return length(p-axis*clamp(dot(p,axis)/max(dot(axis,axis),.00001),0.,1.));
   }
   // Closest approach of a reflected ray to the moving shell centreline.
   float shellReflection(vec3 ray,vec3 a,vec3 b,float blur){
    vec3 axis=b-a,p=a-railWorld+vec3(0.,.062,0.);
    vec3 side=axis-ray*dot(axis,ray);
    float t=clamp(-dot(side,p)/max(.00001,dot(side,side)),0.,1.);
    vec3 delta=p+t*axis;
    float d=dot(delta,ray);
    float edge=.008+abs(d)*blur*blur;
    return smoothstep(.015,.07,d)*(1.-smoothstep(.38,1.12,d))*
     (1.-smoothstep(.05-edge,.05+edge,length(delta-d*ray)));
   }
  `+shader.fragmentShader.replace('#include <aomap_fragment>',`
   #include <aomap_fragment>
   float gap=min(soleDistance(soleEnds[0],soleEnds[1]),soleDistance(soleEnds[2],soleEnds[3]));
   float contact=1.-smoothstep(.028,.115,gap);
   ${qualityLevel.samples?`
   if(!liveReflection&&gap<1.22){
    vec3 ray=reflect(normalize(railWorld-cameraPosition),normalize(normal*mat3(viewMatrix)));
    float boot=max(shellReflection(ray,soleEnds[0],soleEnds[1],roughnessFactor),
                   shellReflection(ray,soleEnds[2],soleEnds[3],roughnessFactor));
    reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,
      vec3(.34,.32,.29)*diffuseColor.rgb,boot*.78*(1.-roughnessFactor));
   }`:''}
   reflectedLight.indirectDiffuse*=1.-.64*contact;
   reflectedLight.indirectSpecular*=1.-.78*contact;
   reflectedLight.directSpecular*=1.-.5*contact;
  `)
 }

 // Small merge (the trimmed three package has no BufferGeometryUtils): position, normal, uv.
 function mergeGeometries(list){
  const parts=list.map(g=>g.index?g.toNonIndexed():g),out=new T.BufferGeometry()
  for(const [name,size] of [['position',3],['normal',3],['uv',2]]){
   const total=parts.reduce((n,g)=>n+g.attributes[name].count,0),data=new Float32Array(total*size)
   let o=0
   for(const g of parts){data.set(g.attributes[name].array,o);o+=g.attributes[name].array.length}
   out.setAttribute(name,new T.BufferAttribute(data,size))
  }
  return out
 }
 const add=(geo,mat,shadow=true)=>{const m=new T.Mesh(geo,mat);m.castShadow=m.receiveShadow=shadow;scene.add(m);return m}

 // World-space UVs (metres) for axis-aligned boxes after they are moved in place.
 function worldUV(geo){
  const p=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv
  for(let i=0;i<p.count;i++){
   const ax=abs(n.getX(i)),ay=abs(n.getY(i))
   const [u,v]=ay>.5?[p.getX(i),p.getZ(i)]:ax>.5?[p.getZ(i),p.getY(i)]:[p.getX(i),p.getY(i)]
   uv.setXY(i,u,v)
  }
  return geo
 }
 function boxGeo(x0,x1,y0,y1,z0,z1){
  const g=new T.BoxGeometry(x1-x0,y1-y0,z1-z0)
  g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)
  return worldUV(g)
 }

 function streetDetails({roadPoint,roadBox,H,mergeGeometries,add}){
  const frame=[],slots=[]
  for(const a of [-32.2,-11.3,6.1,28.5])for(const b of [2.78,11.12]){
   frame.push(roadBox(b,b+.34,H-.005,H-.002,a,a+.69))
   for(let j=0;j<12;j++){
    const x=a+.034+j*.053
    for(const offset of [.028,.181])slots.push(roadBox(b+offset,b+offset+.13,H-.002,H-.001,x,x+.031))
   }
  }
  const iron=new T.MeshStandardMaterial({color:0x544e47,roughness:.65,metalness:.71})
  add(mergeGeometries(frame),iron,false).receiveShadow=true
  add(mergeGeometries(slots),new T.MeshStandardMaterial({color:0x161412}),false).receiveShadow=true
 }

 const reseed=value=>{seed=value}
 return {reseed,rand,concrete,walk,grass,asphalt,canopyShade,plantNormals,grassLook,hardWear,paint,fence,fixing,railSteel,updateRailContact,mergeGeometries,add,worldUV,boxGeo,streetDetails}
}
