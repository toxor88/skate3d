// @ts-check
import * as T from 'three'
import {surf} from './path.js'

const {sin,cos,min,random,PI,hypot}=Math
const DROPS=2800,STRIPES=420,GRAVITY=9.8,DRYING=30

/** Keeps the alpha channel, where puddles mark themselves for the camera pass. */
const overWater=/** @type {const} */({transparent:true,depthWrite:false,blending:T.CustomBlending,
 blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})

/**
 * Water thrown up by the wheels in a puddle and the wet stripes they leave behind it. Everything
 * moves in the vertex shaders; the CPU only writes a drop or a stretch of stripe once.
 * @param {object} o
 * @param {T.Scene} o.scene
 * @param {(x:number,z:number)=>number} o.puddleAt  0..1, dallas/wet.js
 * @param {number[]} o.light  colour of the lit drops
 */
export function createSplash({scene,puddleAt,light}){
 const clock={value:0},height={value:720}
 // ---- drops
 const attribute=(/** @type {number} */n,/** @type {number} */size)=>new T.BufferAttribute(new Float32Array(n*size),size).setUsage(T.DynamicDrawUsage)
 const start=attribute(DROPS,3),speed=attribute(DROPS,3),kind=attribute(DROPS,4)
 const drops=new T.BufferGeometry().setAttribute('position',start).setAttribute('speed',speed).setAttribute('kind',kind)
 const spray=new T.Points(drops,new T.ShaderMaterial({...overWater,
  uniforms:{clock,height,light:{value:new T.Color(light[0],light[1],light[2])}},
  // kind: birth, life, size in metres, opacity
  vertexShader:`
   attribute vec3 speed;attribute vec4 kind;
   uniform float clock,height;
   varying float opacity;varying vec3 streak;
   void main(){
    float t=clock-kind.x;
    if(t<0.||t>=kind.y){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;opacity=0.;return;}
    vec3 now=speed-vec3(0.,${GRAVITY.toFixed(1)}*t,0.);
    vec4 p=viewMatrix*vec4(position+speed*t-vec3(0.,${(GRAVITY/2).toFixed(1)}*t*t,0.),1.);
    vec2 across=(mat3(viewMatrix)*now).xy;
    float fast=length(across);
    // Fast drops draw out into short streaks.
    streak=vec3(fast>.01?across/fast:vec2(1.,0.),1.+min(1.6,fast*.6));
    gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(kind.z*streak.z*projectionMatrix[1][1]*height*.5/max(.05,-p.z),1.5,120.);
    opacity=kind.w*(1.-smoothstep(.6,1.,t/kind.y));
   }`,
  fragmentShader:`
   uniform vec3 light;varying float opacity;varying vec3 streak;
   void main(){
    vec2 p=(gl_PointCoord-.5)*vec2(2.,-2.);
    vec2 q=vec2(dot(p,streak.xy),dot(p,vec2(-streak.y,streak.x))*streak.z);
    float body=1.-smoothstep(.35,1.,length(q));
    if(body<=0.)discard;
    gl_FragColor=vec4(light*(.75+.6*body*step(0.,q.y)),opacity*body);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 }))
 spray.frustumCulled=false
 spray.renderOrder=3
 spray.onBeforeRender=renderer=>{
  const target=renderer.getRenderTarget()
  height.value=target?target.height:renderer.domElement.height
 }
 let next=0
 /** @param {number} x @param {number} y @param {number} z @param {number} vx @param {number} vy @param {number} vz @param {number} size @param {number} opacity */
 function drop(x,y,z,vx,vy,vz,size,opacity){
  const i=next;next=(next+1)%DROPS
  start.setXYZ(i,x,y+.004,z);speed.setXYZ(i,vx,vy,vz)
  kind.setXYZW(i,clock.value,2*vy/GRAVITY+.02,size,opacity)
  start.needsUpdate=speed.needsUpdate=kind.needsUpdate=true
 }
 /** Water thrown to both sides and a little along with the wheel. @param {T.Vector3} at @param {number} dx @param {number} dz @param {number} pace @param {number} force */
 function throwWater(at,dx,dz,pace,force){
  const side=random()<.5?-1:1,out=side*(.25+random()*.95)*force,along=pace*(.12+.42*random()),mist=random()<.16
  drop(at.x-dz*side*.012,at.y,at.z+dx*side*.012,dx*along-dz*out,(.5+2.1*random()**1.6)*force,dz*along+dx*out,
   mist?.03+.04*random():.004+.008*random()**2,mist?.07:.8)
 }

 // ---- wet stripes: separate quads, the oldest is overwritten
 const spot=attribute(STRIPES*4,3),mark=attribute(STRIPES*4,3),up=new Float32Array(STRIPES*12),index=[]
 for(let i=0;i<STRIPES;i++){
  const a=i*4
  index.push(a,a+1,a+2,a+2,a+1,a+3)
  for(let k=0;k<4;k++){up[(a+k)*3+1]=1;mark.setXYZ(a+k,-1e4,0,k%2?1:-1)}
 }
 const trail=new T.BufferGeometry().setAttribute('position',spot).setAttribute('mark',mark).setAttribute('normal',new T.BufferAttribute(up,3))
 trail.setIndex(index)
 const film=new T.MeshStandardMaterial({color:0x050505,roughness:.16,...overWater,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-6})
 // mark: birth, amount of water, side of the stripe
 film.onBeforeCompile=sh=>{
  sh.uniforms.clock=clock
  sh.vertexShader='attribute vec3 mark;varying vec3 stripe;varying vec2 stripeAt;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstripe=mark;stripeAt=position.xz;')
  sh.fragmentShader='uniform float clock;varying vec3 stripe;varying vec2 stripeAt;\n'+sh.fragmentShader.replace('#include <lights_fragment_end>',`
   #include <lights_fragment_end>
   // A full mirror of the sky would be as light as the ground around it.
   reflectedLight.indirectSpecular*=.25;
  `).replace('#include <opaque_fragment>',`
   float age=(clock-stripe.x)/${DRYING.toFixed(1)};
   // Dries from the edges, in blotches.
   float blot=.5+.25*sin(stripeAt.x*71.+3.*sin(stripeAt.y*43.))+.25*sin(stripeAt.y*83.+2.*sin(stripeAt.x*37.));
   float left=stripe.y*(1.-smoothstep(.25,1.,age+.25*blot*step(.02,age)));
   diffuseColor.a=.8*smoothstep(0.,.35,left-.45*abs(stripe.z)*(1.25-left)-.12*blot);
   #include <opaque_fragment>
  `)
 }
 film.customProgramCacheKey=()=>'wetStripe'
 const stripes=new T.Mesh(trail,film)
 stripes.frustumCulled=false
 stripes.receiveShadow=true
 stripes.renderOrder=2
 scene.add(stripes,spray)
 let slot=0

 const ends=[-.105,.105],here=new T.Vector3()
 const wheels=[0,1,2,3].map(()=>({at:new T.Vector3(),down:false,known:false,owed:0}))
 const tracks=[0,1].map(()=>({at:new T.Vector3(),left:new T.Vector3(),right:new T.Vector3(),water:0,open:false}))

 /** @param {number} foot @param {T.Vector3} at @param {boolean} wettable @param {number} puddle */
 function track(foot,at,wettable,puddle){
  const t=tracks[foot],dx=at.x-t.at.x,dz=at.z-t.at.z,step=hypot(dx,dz)
  if(!wettable||step>1){
   // In the air the wheels keep some of their water.
   if(step>1)t.water=0
   t.open=false;t.at.copy(at);return
  }
  if(puddle>.35)t.water=1
  if(step<.05)return
  if(puddle<=.35)t.water*=Math.exp(-step/2.6)
  const strength=t.water*(1-puddle)
  t.at.copy(at)
  if(strength<.04){t.open=false;return}
  const w=(.0055+.0035*strength)/step,l=here.set(at.x+dz*w,at.y+.0025,at.z-dx*w),rx=at.x-dz*w,rz=at.z+dx*w
  if(t.open){
   const a=slot*4;slot=(slot+1)%STRIPES
   spot.setXYZ(a,t.left.x,t.left.y,t.left.z);spot.setXYZ(a+1,t.right.x,t.right.y,t.right.z)
   spot.setXYZ(a+2,l.x,l.y,l.z);spot.setXYZ(a+3,rx,l.y,rz)
   for(let k=0;k<4;k++)mark.setXYZ(a+k,clock.value,strength,k%2?1:-1)
   spot.needsUpdate=mark.needsUpdate=true
  }
  t.left.copy(l);t.right.set(rx,l.y,rz);t.open=true
 }

 const point=new T.Vector3()
 /**
  * Once per drawn frame, after the feet have been posed.
  * @param {T.Object3D[]} feet @param {number} dt  seconds of play, slowed down with the game
  */
 function update(feet,dt){
  if(dt<=0)return
  clock.value+=dt
  feet.forEach((foot,f)=>{
   foot.updateWorldMatrix(true,false)
   ends.forEach((end,e)=>{
    const wheel=wheels[f*2+e]
    point.set(end,0,0).applyMatrix4(foot.matrixWorld)
    const ground=surf(point.x,point.z),hard=ground.kind==='plaza'||ground.kind==='path'
    const down=hard&&point.y-ground.y<.035,puddle=down?puddleAt(point.x,point.z):0
    point.y=ground.y
    if(e===0)track(f,point,down,puddle)
    const dx=point.x-wheel.at.x,dz=point.z-wheel.at.z,step=hypot(dx,dz),pace=step/dt
    if(wheel.known&&puddle>.4&&step<1&&pace>.35){
     const ux=dx/step,uz=dz/step,force=min(1.35,.3+pace*.14)
     // Landing in the water throws up a crown.
     if(!wheel.down)for(let i=0;i<60;i++){
      const a=random()*2*PI,out=.35+random()*1.5
      drop(point.x,point.y,point.z,cos(a)*out+ux*pace*.2,.9+random()*1.9,sin(a)*out+uz*pace*.2,i%6?.004+.009*random():.04+.04*random(),i%6?.8:.14)
     }
     wheel.owed+=step*(60+14*min(pace,8))
     while(wheel.owed>=1){
      wheel.owed--
      const back=random()
      throwWater(here.set(point.x-dx*back,point.y,point.z-dz*back),ux,uz,pace,force)
     }
    }else wheel.owed=0
    wheel.at.copy(point);wheel.down=down;wheel.known=true
   })
  })
 }
 return {update,clock}
}
