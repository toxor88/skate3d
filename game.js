import * as T from 'three'
import * as DS from './skate-stride.js'
import {loadMaterials,plazaOcclusion,mountFinish} from './materials.js'

const gpu=!!T.WebGPURenderer
const graphics=gpu?await import('./gpu-materials.js'):await import('./materials.js')
const {stoneMaterial,railFinish,makeCameraPass}=graphics
// MSAA belongs on the GPU scene pass, not on the final screen quad.
const renderer=gpu?new T.WebGPURenderer({antialias:false}):new T.WebGLRenderer({antialias:true})
if(gpu)await renderer.init()
const comparison=window.macbaCompare?.(renderer,gpu)
document.body.append(renderer.domElement)

renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
renderer.toneMapping=T.ACESFilmicToneMapping
const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,1,.025,400)
import {loadSkates,buildPlaza} from './scene.js'
const message=document.querySelector('main'),speedLabel=document.querySelector('b'),meter=document.querySelector('progress')
const {sin,cos,PI,max,min}=Math
message.textContent='MACBA · A tér betöltése…'
const [surfaces,feet]=await Promise.all([loadMaterials(renderer),loadSkates()]).catch(e=>{
 message.textContent='A pálya betöltése nem sikerült.'
 throw e
})
renderer.toneMappingExposure=.92
scene.fog=new T.FogExp2(0xc9d1db,.005)
scene.environment=surfaces.hdr
scene.environmentIntensity=.43
scene.background=surfaces.sky
scene.backgroundIntensity=.55
// Frame the low cloud band over the roofline.
scene.backgroundRotation.set(0,1.3,0)
scene.environmentRotation.copy(scene.backgroundRotation)
const sun=new T.DirectionalLight(0xfff0d7,1.22)
sun.castShadow=true
sun.shadow.mapSize.set(1536,1536)
Object.assign(sun.shadow.camera,{left:-2.7,right:2.7,bottom:-2.7,top:2.7,near:.1,far:14})
sun.shadow.camera.updateProjectionMatrix()
sun.shadow.normalBias=.0006
sun.shadow.bias=-.00005
scene.add(sun,sun.target,new T.HemisphereLight(0xb9dbff,0xffdbbf,.52))
const rider=new T.Group()
scene.add(rider)
message.remove()
rider.add(...feet)
// Keep contact shadows level even when a boot rolls or lifts.
const contacts=feet.map(foot=>foot.children.filter(child=>child.material?.transparent).map(mesh=>{
 const anchor=mesh.position.clone()
 anchor.y=.029
 const material=mesh.material
 material.polygonOffset=true
 material.polygonOffsetFactor=-1
 material.polygonOffsetUnits=-2
 rider.add(mesh)
 return {mesh,anchor,opacity:material.opacity}
}))
function updateContacts(i,foot){
 for(const {mesh,anchor,opacity} of contacts[i]){
  const center=mesh.position.copy(anchor).applyQuaternion(foot.quaternion).add(foot.position)
  const level=surface(rider.position.x,rider.position.z)
  const height=Math.max(0,rider.position.y-level+center.y-.029)
  mesh.visible=height<.09
  mesh.material.opacity=opacity*(1-T.MathUtils.smoothstep(height,0,.09))/(1+height*65)
  mesh.position.y=level+.0015-rider.position.y
  mesh.rotation.set(-PI/2,foot.rotation.y,0,'YXZ')
 }
}
const keys=new Set()
const strideQuery=new URLSearchParams(location.search)
const stride=new DS.SkateStride((strideQuery.get('stride')??localStorage.getItem('skate-stride-mode'))==='orig'?'orig':'video')
const rollingSpecs=DS.calibrateWheels(feet),wheelMotion=new DS.SkateWheelMotion(rollingSpecs)
const strideSelect=document.querySelector('#strideMode')
function selectStride(mode){
 stride.setMode(mode);if(strideSelect)strideSelect.value=stride.mode
 localStorage.setItem('skate-stride-mode',stride.mode)
}
if(strideSelect){strideSelect.value=stride.mode;strideSelect.onchange=()=>{selectStride(strideSelect.value);strideSelect.blur()}}
let driveExitFrom=null
let speed,turn,heading,follow,phase,push,brake,spin
const hud=document.createElement('main')
document.body.append(hud)
hud.style.cssText='top:6vh;text-align:right;width:96%;font:italic 900 22px Arial'
let charge,flight,duration,angle,rotation,startSpin,fakie,impact,result
// Parallel approaches, measured in metres. The ledge extends toward +Z.
const spots=[

 {rail:true,start:10,end:20,z:1.5,h:.45,width:.033,supports:[10.25,13.4,16.6,19.75],name:'Korlát'},
 {start:10,end:20,z:4.5,h:.35,width:.65,name:'Padka'},
 {start:-8,end:16,z:-8,h:.39,width:.82,name:'Hosszú padka'},
 {start:-19,end:2,z:12,h:.32,width:1.1,name:'Gránitpadka'},
 {start:-19,end:-9,z:-2,h:.44,width:.75,name:'Magas padka'}
]
const starts=spots.map(o=>[o.start-8.5,0,o.z,0])
starts.push([31,.841,0,PI],[10,0,11,0],[-13,0,3,-.13])
const steel=new T.MeshStandardMaterial({color:0x596068,metalness:.64,roughness:.49})
const agedIron=new T.MeshStandardMaterial({color:0x423e38,metalness:.48,roughness:.67})
function metal(geo,x,y,z){
 const m=new T.Mesh(geo,steel)
 m.position.set(x,y,z)
 m.castShadow=m.receiveShadow=true
 scene.add(m)
 return m
}
const rail=spots[0],plate=mountFinish()
const tube=metal(new T.CylinderGeometry(rail.width,rail.width,rail.end-rail.start,40),(rail.start+rail.end)/2,rail.h-rail.width,rail.z)
tube.material=railFinish()
tube.rotation.z=PI/2
for(const x of [rail.start+.001,rail.end-.001]){
 const cap=metal(new T.CylinderGeometry(.028,.028,.004,24),x,rail.h-rail.width,rail.z)
 cap.rotation.z=PI/2
 cap.material=agedIron
}
for(const x of rail.supports){
 metal(new T.CylinderGeometry(.027,.027,rail.h-.04,16),x,(rail.h-.04)/2,rail.z)
 metal(new T.BoxGeometry(.16,.015,.22),x,.008,rail.z).material=plate
 for(const y of [.018,rail.h-.063]){
  const weld=metal(new T.TorusGeometry(.026,.004,5,20),x,y,rail.z)
  weld.rotation.x=PI/2
  weld.material=agedIron
 }
 for(const sx of [-.055,.055])for(const sz of [-.082,.082]){
  metal(new T.CylinderGeometry(.011,.013,.009,6),x+sx,.019,rail.z+sz)
 }
}
const ground=new T.Mesh(new T.PlaneGeometry(90,80),stoneMaterial(surfaces.floor,'plaza',plazaOcclusion(spots),spots))
ground.rotation.x=-PI/2
ground.receiveShadow=true
scene.add(ground)
const facade=buildPlaza(scene,spots,surfaces,stoneMaterial)
// Render the district shadow once. The small moving shadow map resolves the skates.
const daylight=new T.DirectionalLight(0xffedda,4.35)
daylight.position.set(-55,47,-38)
daylight.castShadow=true
Object.assign(daylight.shadow.camera,{left:-46,right:46,top:44,bottom:-44,near:1,far:156})
daylight.shadow.mapSize.set(3072,3072)
// Set the WebGPU depth convention before the first shadow matrix is cached.
if(gpu)daylight.shadow.camera.coordinateSystem=renderer.coordinateSystem
daylight.shadow.camera.updateProjectionMatrix()
daylight.shadow.bias=-.00015
daylight.shadow.normalBias=.018
// During the cube capture WebGPU initializes its shadow pipelines on demand.
daylight.shadow.autoUpdate=gpu
daylight.shadow.needsUpdate=true
scene.add(daylight)
if(gpu)graphics.combineShadows(sun,daylight)
const renderFrame=makeCameraPass(renderer,scene,camera,feet)
if(renderFrame.effects)comparison?.connect?.(renderFrame.effects)
let bake=true
function surface(x,z){
 if(x>=26)return .841
 if(x>=18&&z>=8&&z<=14)return (x-18)*.105
 if(x>=23.2&&Math.abs(z)<=5)return .21*min(4,1+Math.floor((x-23.2)/.7))
 return 0
}
let topsideView=0,grooveView=0,cameraSlide=0,lane=0,grind,origin,vy,skip,falling
let target=null,plateSide=0,contactTime=0,offset=0
let topside=false,mizou=false,makio=false,reverseFoot=false
let groove=null
let plateInput=null
function clearGrindInput(){
 plateInput=null
 plateSide=0
 groove=null
 topside=mizou=makio=reverseFoot=false
}
let edge=1,edgeShift=0,takeoffZ=0,approach=1
// +1 means the low-Z edge. Freeze the approach before landing assistance.
function approachSide(o){
 const delta=o.z+(!o.rail?o.width/2:0)-takeoffZ
 return Math.abs(delta)>.025?Math.sign(delta):Math.sign(sin(heading))||Math.sign(cos(heading))
}
let takeoffFakie=false
function plateOrientation(){
 return (topside?-1:1)*(takeoffFakie?-1:1)
}
function requiredSide(){
 return -plateSide*plateOrientation()
}
function straightRail(o){
 return o.rail&&Math.abs(takeoffZ-o.z)<=.025&&Math.abs(sin(heading))<=sin(T.MathUtils.degToRad(2))
}
// The approach selects the plate foot. The opposite arrow reverses the other skate.
// Keep the input through takeoff even if the player already released the arrows.
function resolvePlateGrind(o){
 if(!plateInput||!o)return
 const {arrow,reverseOnRail}=plateInput
 if(straightRail(o)){
  plateSide=reverseOnRail?-arrow:arrow
 }else{
  plateSide=approachSide(o)*Math.sign(cos(heading))*plateOrientation()
 }
 reverseFoot=arrow!==plateSide
}
function wrongSide(o){
 if(!plateSide||!o||plateInput||straightRail(o))return false
 const center=o.z+(!o.rail?o.width/2:0)
 // Relative to travel, before the jump or any magnetic correction.
 return (takeoffZ-center)*Math.sign(cos(heading))*requiredSide()<=0
}
function sideHint(){
 return trickName()+' • '+(requiredSide()<0?'Balról':'Jobbról')+' érkezz'
}
function ledgeSide(){
 return plateSide||groove ? approach : 1
}
function planGrind(v){
 const p=rider.position,vx=speed*cos(heading)
 if(Math.abs(vx)<1||Math.abs(sin(heading))>.65)return v
 for(const o of spots){
  const {start,end}=o
  const h=o.h-.035
  const entry=((vx>0?start+.24:end-.24)-p.x)/vx
  // Solve the ballistic arc for the first usable point on the edge.
  const t=max(entry,Math.sqrt(2*h/9.81)+.09)
  const assisted=max(v,h/t+4.905*t)
  if(assisted>4.18)continue
  const hit=(assisted+Math.sqrt(assisted**2-19.62*h))/9.81
  const x=p.x+vx*hit
  const dz=o.z-p.z-speed*sin(heading)*hit
  const miss=!o.rail?min(Math.abs(dz),Math.abs(dz+o.width)):Math.abs(dz)
  if(x<start+.22||x>end-.22||miss>.64)continue
  approach=approachSide(o)
  target=o
  contactTime=hit
  offset=dz
  return assisted
 }
 return v
}
// Buffer the whole chord so, for example, Up + Left does not start a Farv first.
const switchFrom=feet.map(()=>new T.Object3D())
const exitPose=feet.map(()=>new T.Object3D())
const switchDuration=.30
let queuedTrick=null,switchTime=null,returnFrom=null
const comboPanel=document.querySelector('#combo')
const comboCount=comboPanel.querySelector('strong'),comboPath=comboPanel.querySelector('span')
let chain=[],summaryTime=0
function clearChain(){
 chain=[]
 summaryTime=0
 comboPanel.hidden=true
}
function recordTrick(name){
 chain.push(name)
 if(chain.length<2)return
 comboCount.textContent=chain.length+'×'
 comboPath.textContent=(chain.length>4?'… → ':'')+chain.slice(-4).join(' → ')
 comboPanel.hidden=false
}
function recordSpin(){
 if(rotation)recordTrick(Math.abs(rotation)===PI?'180°':'360°')
}
function readChord(code){
 if(code==='KeyF')return {code,input:new Set()}
 if(!code.startsWith('Arrow')&&!code.startsWith('Shift')&&code!=='KeyE')return
 if(![...keys].some(k=>k.startsWith('Arrow')))return
 const input=new Set(keys)
 // Last pressed direction wins briefly overlapping key presses.
 if(code==='ArrowLeft')input.delete('ArrowRight')
 if(code==='ArrowRight')input.delete('ArrowLeft')
 if(code==='ArrowUp')input.delete('ArrowDown')
 if(code==='ArrowDown')input.delete('ArrowUp')
 return {code,input}
}
function selectChord(chord,obstacle){
 clearGrindInput()
 selectGrind(chord.code,chord.input)
 resolvePlateGrind(obstacle)
}
function enterGrindCamera(){
 cameraExit=null
 cameraEntry={time:0,grooveView,topsideView,cameraSlide}
}
function changeTrick(chord){
 const previous={plateInput,plateSide,groove,topside,mizou,makio,reverseFoot}
 for(let i=0;i<2;i++)placeGrindFoot(switchFrom[i],i?-1:1,1)
 takeoffFakie=fakie
 selectChord(chord,grind)
 if(wrongSide(grind)||trickName()===result){
  ({plateInput,plateSide,groove,topside,mizou,makio,reverseFoot}=previous)
  return
 }
 switchTime=0
 enterGrindCamera()
}
function stepSwitch(dt){
 if(queuedTrick)queuedTrick.delay-=dt
 if(switchTime!==null){
  switchTime+=dt
  if(switchTime<switchDuration)return
  switchTime=null
  result=trickName()
  recordTrick(result)
 }
 if(queuedTrick&&queuedTrick.delay<=0&&!keys.has('Space')){
  changeTrick(queuedTrick)
  queuedTrick=null
 }
}
function blendSwitch(foot,i){
 const from=switchFrom[i],t=switchTime/switchDuration
 const ease=T.MathUtils.smoothstep(t,0,1)
 const arc=4*t*(1-t)
 const travel=foot.position.distanceTo(from.position)
 const turn=from.quaternion.angleTo(foot.quaternion)
 // Keep a planted foot down. Separate the skates laterally when they trade places.
 const crossing=foot.position.x*from.position.x<-.01
 foot.position.lerp(from.position,1-ease)
 foot.quaternion.slerp(from.quaternion,1-ease)
 foot.position.y+=arc*min(.16,travel*.27+turn*.038)
 if(crossing)foot.position.z+=(i?-1:1)*.125*arc
}
// Re-lock only on fresh input and only if there is enough surface left at touchdown.
function planReturn(chord){
 const hit=2*vy/9.81
 const x=rider.position.x+speed*cos(heading)*(hit-flight)
 if(flight>=hit||x<skip.start+.22||x>skip.end-.22)return
 takeoffZ=returnFrom.takeoffZ
 takeoffFakie=Math.abs(rotation)===PI?!fakie:fakie
 approach=returnFrom.edge
 selectChord(chord,skip)
 target=skip
 contactTime=hit
 offset=0
}
const cameraBlendTime=1.2
let cameraEntry=null,cameraExit=null
function launch(v,drop=false){
 driveExitFrom=!grind&&flight<0&&!fakie&&stride.blend>0&&stride.running?[rollingStance(0),rollingStance(1)]:null
 returnFrom=grind&&!drop?{takeoffZ,edge}:null
 if(grind){
  for(let i=0;i<2;i++){
   placeGrindFoot(exitPose[i],i?-1:1,1)
   if(switchTime!==null)blendSwitch(exitPose[i],i)
  }
 }
 if(!grind)clearChain()
 queuedTrick=null
 switchTime=null
 if(grind){
  cameraEntry=null
  cameraExit={time:0,topsideView,grooveView,cameraSlide,crouch:charge}
 }
 takeoffFakie=fakie
 takeoffZ=rider.position.z
 edgeShift=0
 target=null
 if(grind)clearGrindInput()
 else if(!drop){
  v=planGrind(v)
  selectGrind()
  resolvePlateGrind(target)
 }
 origin=rider.position.y
 vy=v
 duration=(v+Math.sqrt(v*v+19.62*origin))/9.81
 flight=charge=impact=rotation=turn=brake=push=0
 skip=grind
 grind=null
 falling=drop
}
function chooseSpin(){
 if(falling)return
 if(rotation || flight/duration>.38)return
 const dir=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
 if(!dir)return
 rotation=dir*PI*((keys.has('ShiftLeft')||keys.has('ShiftRight'))?2:1)
 if(target){
  takeoffFakie=Math.abs(rotation)===PI?!fakie:fakie
  resolvePlateGrind(target)
 }
 startSpin=flight
 result=(dir<0?'← ':'→ ')+(Math.abs(rotation)===PI?'180°':'360°')
}
function reset(){
 stride.reset();wheelMotion.reset();driveExitFrom=null
 queuedTrick=switchTime=returnFrom=null
 clearChain()
 renderFrame.reset?.()
 edge=1; edgeShift=0; target=null; clearGrindInput()
 cameraEntry=cameraExit=null
 topsideView=grooveView=cameraSlide=0; grind=skip=null; falling=false; origin=vy=0
 charge=duration=angle=rotation=startSpin=impact=0
 flight=-1
 fakie=false
 result=''
 keys.clear()
 speed=turn=heading=follow=phase=push=brake=spin=0
 const [x,y,z,angle0]=starts[lane]
 rider.position.set(x,y,z)
 follow=heading=angle0
 rider.rotation.y=-heading
}
reset()
function selectGrind(code='',input=keys){
 const up=input.has('ArrowUp'),down=input.has('ArrowDown')
 const shift=input.has('ShiftLeft')||input.has('ShiftRight')
 const side=Number(input.has('ArrowRight'))-Number(input.has('ArrowLeft'))
 if(side&&(!plateSide||code.startsWith('Arrow')||code.startsWith('Shift')||code==='KeyE')){
  groove=null
  mizou=down
  topside=shift
  // Up selects Soul/Acid, down selects Mizou/Pornstar. Shift selects the topside pair.
  const paired=mizou||up
  plateInput=paired?{arrow:side,reverseOnRail:input.has('KeyE')}:null
  plateSide=side
  reverseFoot=false
  makio=!mizou&&!up
  resolvePlateGrind(target)
 }
 else if(!side&&(up||down)){
  // Keep a buffered combination when the player releases one arrow before takeoff.
  const vertical=code==='ArrowDown'||code==='ArrowUp'
  if(plateSide&&!vertical)return
  if(!groove||vertical||code.startsWith('Shift')){
   clearGrindInput()
   const farv=up&&(!down||code==='ArrowUp')
   groove={farv,backside:shift}
  }
 }
 else if(!groove&&!plateSide&&input.has('KeyE'))plateSide=fakie?-1:1
}
function grooveDirection(){
 return (groove.backside?1:-1)*approach*Math.sign(cos(heading))
}
function trickName(){
 if(groove)return (groove.backside?'Backside ':'')+(groove.farv?'Farv':'Royale')
 if(!plateSide)return 'Frontside'
 const side=plateSide<0?'Bal ':'Jobb '
 if(mizou&&reverseFoot)return side+(topside?'Top Pornstar':'Pornstar')
 if(reverseFoot)return side+(topside?'Top Acid':'Acid')
 if(makio)return side+(topside?'Fishbrain':'Makio')
 if(mizou)return side+(topside?'Sweatstance':'Mizou')
 return side+(topside?'Topsoul':'Soul')
}
onkeydown=e=>{
 if(comparison?.playing)return
 keyDown(e)
}
function keyDown(e){
 if(e.target?.tagName==='SELECT'||e.ctrlKey||e.altKey||e.metaKey)return
 if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault()
 if(e.repeat)return
 if(e.code==='KeyJ'){selectStride(stride.mode==='video'?'orig':'video');return}
 if(e.code==='KeyP')document.body.classList.toggle('clean')
 if(e.code==='Space'&&flight<0&&!grind){clearGrindInput()}
 if(/^Digit[1-8]$/.test(e.code)){lane=Number(e.code.slice(-1))-1;reset()}
 else if(e.code==='KeyR')reset()
 else {
  keys.add(e.code)
  if(grind||returnFrom){
   const chord=readChord(e.code)
   if(chord&&grind)queuedTrick={...chord,delay:.085}
   else if(chord&&flight>=0)planReturn(chord)
  }else if(keys.has('Space')||flight>=0)selectGrind(e.code)
 }
}
onkeyup=e=>{
 if(!comparison?.playing)keyUp(e)
}
function keyUp(e){
 if(!keys.delete(e.code)||e.code!=='Space'||flight>=0)return
 const next=queuedTrick
 launch(Math.sqrt(19.62*(.22+.48*charge)))
 result='Ugrás'
 chooseSpin()
 if(returnFrom&&next)planReturn(next)
}
onblur=()=>{if(!comparison?.playing){keys.clear();queuedTrick=null}}
function step(dt){
 if(summaryTime>0){
  summaryTime-=dt
  if(summaryTime<=0)clearChain()
 }
 if(cameraExit&&!grind){
  const exit=cameraExit
  exit.time+=dt
  const remaining=1-T.MathUtils.smoothstep(exit.time,0,cameraBlendTime)
  grooveView=exit.grooveView*remaining
  topsideView=exit.topsideView*remaining
  cameraSlide=exit.cameraSlide*remaining
  if(!remaining)cameraExit=null
 }else if(cameraEntry){
  const entry=cameraEntry
  entry.time+=dt
  const t=T.MathUtils.smoothstep(entry.time,0,cameraBlendTime)
  grooveView=T.MathUtils.lerp(entry.grooveView,groove?grooveDirection():0,t)
  topsideView=T.MathUtils.lerp(entry.topsideView,topside?plateSide*(fakie?-1:1):0,t)
  cameraSlide=T.MathUtils.lerp(entry.cameraSlide,groove||topside?0:edge,t)
  if(t===1)cameraEntry=null
 }
 impact=max(0,impact-dt)
 const p=rider.position,oldY=p.y
 if(grind){
  charge=keys.has('Space')?min(1,charge+dt/.6):0
  speed=max(0,speed-dt*(keys.has('KeyS')?6:.52))
  if(speed<.6||p.x>grind.end-.22||p.x<grind.start+.22){
   launch(.65,true)
  }else stepSwitch(dt)
 }else if(flight>=0){
  chooseSpin()
  flight=min(duration,flight+dt)
  rider.position.y=max(0,origin+vy*flight-4.905*flight*flight)
  // Finish the rotation on the obstacle, which can be above ground.
  const touchdown=target&&!wrongSide(target)?contactTime:duration
  angle=rotation*T.MathUtils.smoothstep(flight,startSpin,touchdown)
  const floorY=surface(p.x,p.z)
  if(flight>=duration||(p.y<=floorY&&vy-9.81*flight<0)){
   if(origin>.8&&!falling&&p.x<23.2&&floorY===0&&Math.abs(p.z)<5)result=rotation?result+' · Big Four':'Big Four'
   p.y=floorY
   if(Math.abs(rotation)===PI)fakie=!fakie
   flight=-1
   angle=0
   skip=target=returnFrom=null
   if(chain.length){
    recordSpin()
    summaryTime=2.2
   }
   impact=.95
  }
 }else{
 const loading=keys.has('Space')
 charge=loading?min(1,charge+dt/.6):0
 const braking=keys.has('KeyS'),drive=keys.has('KeyW')&&!braking&&!loading&&impact<.78
 const ease=1-Math.exp(-9*dt)
 brake+=(Number(braking)*min(speed*3,1)-brake)*ease
 push+=(Number(drive)-push)*ease
 turn+=((loading?0:Number(keys.has('KeyD'))-Number(keys.has('KeyA')))-turn)*ease
 phase+=dt*(.54+speed*.018)*min(1,push*4)
 const stroke=phase%.5
 const originalForce=drive?3.9*(1-.65*speed/9)*(.32+1.5*sin(PI*min(1,stroke/.32))**2):0
 const videoForce=stride.advance(dt,{speed,drive,turn,fakie,loading})
 const force=fakie?originalForce:T.MathUtils.lerp(originalForce,videoForce,stride.blend)
 speed=min(9,max(0,speed+dt*(force-.21-.009*speed*speed-(braking?5.8:0))))
 if(!loading)heading+=turn*dt*(1.65-.055*speed)
 }
 follow+=(heading-follow)*(1-Math.exp(-8*dt))
 rider.rotation.y=-heading-angle+(fakie?PI:0)
 const ox=p.x,oz=p.z
 p.x+=speed*dt*cos(heading)
 p.z+=speed*dt*sin(heading)
 if(p.x< -27.9||p.x>31||Math.abs(p.z)>18.8)speed=0
 p.x=T.MathUtils.clamp(p.x,-27.9,31)
 p.z=T.MathUtils.clamp(p.z,-18.8,18.8)
 const level=surface(p.x,p.z)
 if(!grind){
  if(level>p.y+.04){
   p.x=ox;p.z=oz;speed=0
  }else if(flight<0){
   if(level<p.y-.045)launch(0,true)
   else p.y=level
  }
 }
 if(target&&target!==skip&&!wrongSide(target)){
  const ease=t=>T.MathUtils.smoothstep(t,0,contactTime)
  p.z+=offset*(ease(flight)-ease(flight-dt))
  if(!target.rail){
   edge=ledgeSide()
   const shift=(edge<0?target.width:0)*ease(flight)
   p.z+=shift-edgeShift
   edgeShift=shift
  }
 }
 if(!grind)for(const o of spots){
  const {start,end}=o
  const dz=p.z-o.z
  const top=o.h-.035
  if(p.x<start-.16||p.x>end+.16)continue
  if(skip===o&&(target!==o||wrongSide(o))){
   // Move clear of the edge when dropping off or jumping out.
   if(p.y<o.h+.04&&flight>=0&&vy<=9.81*flight)p.z-=edge*dt*1.65
   if(flight>=0)continue
   skip=null
  }
  if(wrongSide(o)&&flight>=0){
   if(target===o||Math.abs(dz)<.38)result=sideHint()
  }else if(target===o&&flight<contactTime)continue
  if(!wrongSide(o)&&(target===o||(flight>=0&&oldY>=top&&p.y<=top&&Math.abs(dz)<.38&&
     speed>.85&&Math.abs(sin(heading))<.55&&p.x>start+.21&&p.x<end-.21))){
   if(o===skip&&returnFrom){
    approach=edge=returnFrom.edge
   }else{
    approach=approachSide(o)
    if(!target)resolvePlateGrind(o)
    edge=ledgeSide()
   }
   edgeShift=0
   target=null
   grind=o
   skip=returnFrom=null
   enterGrindCamera()
   if(Math.abs(rotation)===PI)fakie=!fakie
   heading=Math.round(heading/PI)*PI
   p.z=o.z+(!o.rail&&edge<0?o.width:0)
   p.y=top
   flight=-1
   angle=0
   rider.rotation.y=-heading+(fakie?PI:0)
   result=trickName()
   recordSpin()
   recordTrick(result)
   break
  }
  if(p.y<top&&dz>-.15&&dz<o.width+.15){
   if(ox<=start-.16||ox>=end+.16){p.x=ox;p.z=oz}
   else p.z=o.z+(oz<o.z+o.width/2?-.151:o.width+.151)
   speed=0
  }
 }
 if(flight<0&&!grind)spin-=dt*speed/.029*(fakie?-1:1)
 else stride.advance(dt,{speed,drive:false,ground:false,fakie})
 const rolling=flight<0&&!grind&&!fakie
 wheelMotion.advance(dt,{x:p.x,y:p.y,z:p.z,heading:heading+angle+(fakie?PI:0),
  poses:!fakie&&stride.blend>0?[rollingStance(0),rollingStance(1)]:null,ground:rolling,mode:grind?'grind':rolling?'ground':'air',
  blend:fakie?0:stride.blend,legacyAngle:spin,legacyRate:(fakie?1:-1)*speed/.029,terrain:rollingFloor})
}
function placeGrindFoot(foot,side,blend){
 const backwards=grind?fakie:takeoffFakie
 const dir=backwards?-1:1
 const soul=side===plateSide
 const mirror=groove?grooveDirection():1
 const onRail=(grind||target).rail
 // Leave about 1 cm between the Aeon shells in Pornstar. The rear boot
 // sits at a different angle on a ledge, and faces the other way in fakie.
 const mizouSpacing=!reverseFoot ? .70 : topside ? .38
  : backwards ? (onRail ? .354 : .33) : (onRail ? .40 : .37)
 const xGoal=groove ? side*.25*dir*mirror : makio ? (soul ? 0 : -.16*dir) : mizou ? (soul ? .5 : -.5)*mizouSpacing*dir : plateSide ? (soul ? -1 : 1)*(topside ? .30 : .215)*dir : -side*.215
 const mix=(a,b)=>T.MathUtils.lerp(a,b,blend)

 // Acid keeps the trailing Soul foot and loads the leading outside groove.
 const acidLead=reverseFoot&&!mizou&&!soul
 const angled=plateSide&&!mizou&&!makio&&!reverseFoot
 const rearMizou=mizou&&!soul
 // Reverse both yaw and local bank to keep the rear cuff leaning toward the front foot.
 const rearDirection=reverseFoot?-plateSide:plateSide
 // Farv loads the outer edge of the leading skate, Royale the trailing one.
 const grooveRoll=(groove?.farv?mirror:-mirror)*T.MathUtils.degToRad(42)
 const banked=groove||rearMizou
 const roll=acidLead ? side*T.MathUtils.degToRad(35) : topside&&angled&&!soul ? plateSide*T.MathUtils.degToRad(30) : groove ? grooveRoll : soul?side*T.MathUtils.degToRad(topside?75:25):rearMizou?rearDirection*dir*T.MathUtils.degToRad(56):0
 // Ordinary soul grinds rest on the underside of the outer plate.
 const plateY=.065,plateZ=side*.048
 // Clearance measured on the Aeon FBX meshes at the ledge lip.
 const acidLift=onRail ? .0252 : topside ? .0242 : .0235
 const pornstarLift=onRail ? (backwards ? .0393 : .0461)
  : topside ? (backwards ? .0432 : .0474) : (backwards ? .0449 : .0494)
 const farvLift=onRail ? (side===mirror ? .028 : .0282) : .0312
 const ledgeLift=groove?.farv ? farvLift
  : rearMizou&&reverseFoot ? pornstarLift
  : acidLead ? acidLift
  : !onRail ? (soul ? .011 : angled ? (topside ? .0271 : .022) : groove ? .0318 : rearMizou ? (topside ? .0449 : .0433) : .0085)
  : (topside ? (rearMizou ? .0393 : .0304) : makio&&soul ? .0102 : banked ? .03 : 0)
 // At 75 degrees the frame rests on top and the plate hooks over the side.
 // Aeon FBX contact offsets relative to the rider (35 mm below the lip),
 // fitted separately to the 33 mm rail radius and the 11 mm ledge bevel.
 const topFoot=topside&&soul
 const yGoal=topFoot ? (onRail ? .0503 : .0516)
  : ledgeLift+(soul ? .035-(plateY*cos(roll)-plateZ*sin(roll)) : 0)
 const zGoal=topFoot ? -side*(onRail ? .0396 : .0678)
  : soul ? -(plateY*sin(roll)+plateZ*cos(roll)) : 0
 const lifted=makio&&!soul
 foot.position.set(mix(foot.position.x,xGoal),mix(foot.position.y,lifted ? .49 : yGoal),mix(foot.position.z,lifted ? .31*side : zGoal))
 const toe=soul?0:acidLead?plateSide*T.MathUtils.degToRad(80):angled?-plateSide*PI/4:mizou?rearDirection*PI/2:PI/2*dir*mirror
 const pitch=!soul&&!onRail?-(acidLead ? T.MathUtils.degToRad(23) : angled ? T.MathUtils.degToRad(12) : banked ? .19 : .58)*Math.sign(toe*dir*cos(heading)*edge):0
 foot.rotation.set(mix(foot.rotation.x,lifted ? -.54*side : roll),mix(foot.rotation.y,lifted?-.32*side:toe),mix(foot.rotation.z,lifted ? -1.08 : pitch),'YXZ')
}
function legacyStance(i,allowPush=true){
 const side=i?-1:1,tuck=flight<0?0:sin(PI*flight/duration)
 const squat=charge+.8*sin(PI*min(1,(.95-impact)/.31))
  const t=(phase+i*.5)%1
  // Keep the loaded foot rolling while the other extends and recovers low.
  const effort=fakie||!allowPush?0:push*(1-brake)
  const out=T.MathUtils.smoothstep(t,0,.32)
  const back=T.MathUtils.smoothstep(t,.32,.5)
  const stride=effort*(out-back)
  const lift=effort*4*back*(1-back)
  const weight=effort*sin(2*PI*t)
  const glide=1-effort
  const x=side*(.068*glide-.045*turn-.27*brake)-.40*stride+side*.048*tuck
  const z=side*(.109+.064*weight+.302*stride-.063*brake+.036*squat-.022*tuck)
  const yaw=-side*(.06*glide+T.MathUtils.degToRad(45)*stride)+.12*turn*(1-brake)-(i? .06:1.47)*brake
  const p={x,y:.023*lift+(.045+.02*side)*tuck,z,roll:(fakie?-.32:.32)*turn*min(1,speed/5)*(1-brake)-side*.23*stride,toe:yaw,pitch:-.035*lift-.13*tuck}
  if(fakie){
   // Backward C-cuts: toe in on the outward sweep, toe out on recovery.
   const drive=push*(1-brake)
   const u=2*PI*min(t,.5)
   const arc=drive*sin(u)**2
   p.z+=side*(.22*arc+.045*drive*sin(2*PI*t))
   p.x+=.075*arc
   p.toe+=side*(.06*drive+.38*drive*sin(2*u))
   p.roll-=side*.18*arc
  }
 return p
}
function rollingFloor(x,z){
 const h=surface(x,z),y=rider.position.y
 return Math.abs(h-y)<=.055?h:y
}
function rollingStance(i){
 const original=legacyStance(i)
 if(flight<0&&!grind&&!fakie&&stride.blend>0){
  const p=stride.pose(i,original,legacyStance(i,false),{brake,charge})
  const ch=cos(heading),sh=sin(heading),v=rider.position
  return DS.fitRollingPose(p,rollingSpecs[i],stride.blend,(x,z)=>rollingFloor(v.x+ch*x-sh*z,v.z+sh*x+ch*z)-v.y)
 }
 if(flight>=0&&driveExitFrom&&flight<.12){
  const t=T.MathUtils.smoothstep(flight,0,.12),p={}
  for(const k in original)p[k]=T.MathUtils.lerp(driveExitFrom[i][k],original[k],t)
  return p
 }
 return original
}
function draw(){
 const p=rider.position
 const tuck=flight<0?0:sin(PI*flight/duration)
 const squat=charge+.8*sin(PI*min(1,(.95-impact)/.31))
 const stance=fakie?'FAKIE':''
 hud.textContent=wrongSide(target)?sideHint():grind?grind.name+' · '+(switchTime!==null?trickName()+' …':result):charge?'Ugrás '+Math.round(charge*100)+'%':target?trickName()+' …':flight>=0?result:impact>0?result+'  '+stance:stance
 for(let i=0;i<2;i++){
  const foot=feet[i],side=i?-1:1
  const pose=rollingStance(i)
  foot.position.set(pose.x,pose.y,pose.z)
  foot.rotation.set(pose.roll,pose.toe,pose.pitch,'YXZ')
  if(grind||(target&&!wrongSide(target))){
   const blend=grind?1:T.MathUtils.smoothstep(flight,contactTime*.4,contactTime)
   placeGrindFoot(foot,side,blend)
   if(switchTime!==null)blendSwitch(foot,i)
  }
  // Ease out of the locked pose before tucking for a jump or dropping off.
  if(skip&&flight>=0&&flight<.16){
   const keep=1-T.MathUtils.smoothstep(flight,0,.16)
   foot.position.lerp(exitPose[i].position,keep)
   foot.quaternion.slerp(exitPose[i].quaternion,keep)
  }
  let j=0
  for(const child of foot.children){
   if(child.userData.wheel)child.rotation.z=wheelMotion.angle(i,j++,spin)
  }
  updateContacts(i,foot)
 }




 sun.target.position.copy(p)
 sun.position.copy(p).add(sunOffset)
 const floorCam=Math.max(0,Math.min(p.y,(p.x-22)*.21,.841))
 const descending=T.MathUtils.smoothstep(p.x,22,26)*Math.max(0,-cos(heading))
 const dist=(1.74+.035*speed+.26*tuck)*max(1,.82/camera.aspect)
 const cameraSquat=squat+(cameraExit?cameraExit.crouch*(1-T.MathUtils.smoothstep(cameraExit.time,0,.22)):0)
 const lateral=.62*cameraSlide
 const orbit=topsideView*T.MathUtils.degToRad(48)+grooveView*T.MathUtils.degToRad(55)+T.MathUtils.degToRad(18)*cameraSlide*Math.sign(cos(heading))
 camera.position.set(
  p.x-dist*cos(follow+orbit)+lateral*sin(orbit),
  .66+.42*descending+.018*speed-.05*push+.65*p.y+.35*floorCam-.11*cameraSquat,
  p.z-dist*sin(follow+orbit)-lateral*cos(orbit)
 )
 camera.lookAt(p.x+.65*cos(heading+orbit),.456+.64*p.y-.08*descending+.36*floorCam-.055*cameraSquat,p.z+.65*sin(heading+orbit))
 camera.rotateZ(-.04*turn*speed/9)
 if(keys.has('KeyV')){
  camera.position.set(-16,14,16)
  camera.lookAt(20,3,0)
 }
 speedLabel.textContent=Math.round(speed*3.6)
 meter.value=speed
 if(bake){
  rider.visible=false
  // Probe from the curtain wall to reflect the actual buildings across the plaza.
  facade.visible=false
  const probe=new (gpu?T.CubeRenderTarget:T.WebGLCubeRenderTarget)(256,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const cube=new T.CubeCamera(.15,180,probe)
  cube.position.set(29,6,0)
  cube.update(renderer,scene)
  if(gpu)daylight.shadow.autoUpdate=daylight.shadow.needsUpdate=false
  // Static architecture already contributes to the district shadow.
  // Only update local shadows for moving skates and rideable geometry.
  scene.traverse(m=>{if(m.isInstancedMesh)m.castShadow=false})
  facade.visible=true
  for(const m of facade.userData.windows){m.envMap=probe.texture;m.needsUpdate=true}
  facade.material.envMap=probe.texture
  facade.material.needsUpdate=true
  rider.visible=true
  bake=false
 }
 renderFrame()
}

const sunOffset=daylight.position.clone().normalize().multiplyScalar(7)
onresize=()=>{
 camera.aspect=innerWidth/innerHeight
 camera.updateProjectionMatrix()
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(3200000/(innerWidth*innerHeight))))
 renderer.setSize(innerWidth,innerHeight)
}
onresize()
const fpsTarget=Number(new URLSearchParams(location.search).get('fps')??60),frameGap=fpsTarget>0?800/fpsTarget:0
let last=performance.now()
renderer.setAnimationLoop(()=>{
 const now=performance.now()
 if(now-last<frameGap)return
 let dt=min(.1,(now-last)/1000)
 last=now
 if(!comparison?.advance(now,step,keyDown,keyUp,()=>lane)){
  while(dt>0){const h=min(dt,1/120);step(h);dt-=h}
 }
 draw()
})
