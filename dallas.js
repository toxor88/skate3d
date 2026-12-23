import * as T from 'three'
import {railFinish,getAbrasion,wearField} from './materials.js'
import * as TS from './topsoul.js'
import * as GR from './grinds.js'
import * as DS from './skate-stride.js'
import {camNames,createFeel,createAimCamera} from './dallas/camera.js'
import {createSkateFinish} from './dallas/skate-finish.js'
import {createEnv} from './dallas/env.js'
import {loadAssets} from './dallas/assets.js'
import {createWet,puddleAt} from './dallas/wet.js'
import {createSplash} from './dallas/splash.js'
import {createDaytime} from './dallas/daytime.js'
import {createLighting} from './dallas/lighting.js'
import {createParkMaterials} from './dallas/park-materials.js'
import {createSpot} from './dallas/spot.js'
import {createGrass} from './dallas/grass.js'
import {createTrees} from './dallas/trees.js'
import {createFurniture} from './dallas/furniture.js'
import {createCars} from './dallas/cars.js'
import {createShafts} from './dallas/shafts.js'
import {createLod} from './dallas/lod.js'
import {createDebris} from './dallas/debris.js'
import {createDecals} from './dallas/decals.js'
import {createLitter} from './dallas/litter.js'
import {warmUp} from './dallas/warm-up.js'
import {createFarField} from './dallas/far-field.js'
import {createNeighbourhood} from './dallas/neighbourhood.js'
import {createFlyCamera} from './dallas/free-camera.js'
import {createPoses} from './dallas/poses.js'
import {createBatching} from './dallas/batching.js'
import {createScoring,runPoints,goals} from './dallas/scoring.js'
import {ARC0,ARC1,B0,H,LA,LAND,LAWN,LB,NA,NB,NP,PDS,PS0,PS1,PX,PZ,RAIL,RE,RISE,RS,RUN,SB,SLOPE,STAIR_HALF,TURN,WALL,WALL_IN,WALL_OUT,YL,centre,entryJoints,farS,farY,hillY,hp,kappa,kinks,line,onPath,parkAngle,parkPoint,parkScale,pathDist,phi,railPoint,railSlope,railStretch,railTop,rails,slopeY,smooth,stairY,streetAngle,streetOffset,streetX,streetZ,surf,toPath,toWorld,walkEdges,walkJoints,walkOutline} from './dallas/path.js'

// Dallas Kink, La Mesita Park (8855 Dallas St, La Mesa, CA). Metres.
// Measured from satellite imagery (Esri World Imagery, ~12.5 cm/px) and the reference photo:
//  - one long, gently curving staircase, ~25 m along its centreline, turning ~18° (left going down)
//  - upper and lower flight equal (16 + 16 risers), 2.8 m landing in the middle (a bit shorter than the satellite length, by request); deep park steps (~0.56 m)
//  - ~3.2 m wide between concrete cheek walls, fence on the walls: top tube + 4 bars
//  - Dallas St passes the top at ~60° to the stairs
// Profile: street → short flat rail → flight A → landing → flight B → park path.
const {sin,cos,PI,max,min,abs,sqrt,atan}=Math
const params=new URLSearchParams(location.search)
// ---------------------------------------------------------------- renderer
// Dry or after rain (?wet=1): dallas/wet.js.
const wet=createWet(params)
// Renderer, scene, post targets, lighting toggles and texture helpers live in dallas/env.js.
const {qualityLevel,renderer,scene,camA,message,post,hdrOK,effects,available,setEffects,lighting,ssrEnabled,toggle,pcssBox,setLighting,hdr,bloom,bright,gradeQuad,screenCam,tex,aniso,repeat,canvasTexture,scan,camB,bufferSize,internalSize}=createEnv(params,wet.on)
let postMode=['ao','none'].includes(params.get('post'))?params.get('post'):'full'
function renderPost(){
 if(!post||postMode==='none')return renderer.render(scene,camA)
 if(!hdrOK)return post()
 // Change the off-screen resolution only. Reallocating the visible canvas
 // during gameplay can expose an empty drawing buffer to the compositor.
 renderer.getDrawingBufferSize(bufferSize)
 const scale=qualityLevel.ratio()/qualityLevel.baseRatio()
 internalSize.set(max(1,Math.floor(bufferSize.x*scale)),max(1,Math.floor(bufferSize.y*scale)))
 if(!qualityLevel.samples||postMode==='ao')return post(null,internalSize)
 if(hdr.width!==internalSize.x||hdr.height!==internalSize.y){hdr.setSize(internalSize.x,internalSize.y);bloom.setSize(internalSize.x,internalSize.y)}
 effects.cut=effects.cut||rig.init
 effects.rider.set(S.x,S.y+.14,S.z)
 post(hdr,internalSize,effects)
 effects.cut=false
 shafts?.render(hdr,camA,sunVeil.value)
 bloom.render(renderer,null,hdr,0,false)
 renderer.setRenderTarget(null)
 renderer.render(gradeQuad,screenCam)
}
// Time of day (?time=morning|noon|sunset|evening): everything that depends on it is in dallas/daytime.js.
const day=createDaytime(params)
// Textures, HDR probes, the skate models and the park mesh library load in dallas/assets.js.
const {skater,shadeRecesses,parkAssets,sky,cement,road,turf,facadeMap,facadeNormal,feetA,feetB,trunkScan,fallenLeaf,fallenMask,bodyParts,stepLight,streetLight,lightFrom,carPack,palmPack,streetPack,treePack,shrubPack,debrisPack,roadRelief}=await loadAssets({repeat,tex,aniso,qualityLevel,scan,message,day})
// Skate finish (liner/frame prints, per-material shaders) lives in dallas/skate-finish.js.
const {skateFinish,kit}=createSkateFinish({canvasTexture})
// Sun, sky, haze, skate finish and the skate shadow rig live in dallas/lighting.js.
const {sunDir,skyLookup,skyLook,windTime,sunVeil,clouds,lamps,sun,skateMapSize,detail,followShadow,isolateSkates}=createLighting({scene,renderer,qualityLevel,params,camA,camB,sky,feetA,feetB,kit,skateFinish,shadeRecesses,facadeMap,facadeNormal,repeat,day})
// Light shafts in the haze (dallas/shafts.js), High and up; ?shafts=0 and ?clouds=0 switch the effects off.
const shafts=available&&day.shafts&&params.get('shafts')!=='0'?createShafts({renderer,sun,sunDir,quality:qualityLevel.name,color:day.shafts,depth:post.depth}):null
// ---------------------------------------------------------------- materials
// Parallax depth of the asphalt (dallas/parallax.js); ?pom=0 switches it off for comparison.
const parallax={value:params.get('pom')!=='0'}
// Park materials, their looks and the geometry helpers live in dallas/park-materials.js.
const {reseed,rand,concrete,walk,grass,asphalt,canopyShade,plantNormals,grassLook,hardWear,paint,fence,fixing,railSteel,updateRailContact,mergeGeometries,add,worldUV,boxGeo,streetDetails}=createParkMaterials({scene,aniso,qualityLevel,canvasTexture,cement,road,turf,stepLight,lightFrom,wearField,railFinish,windTime,sun,repeat,ssrEnabled,roadRelief,parallax})
if(wet.on){
 post?.water?.(skyLook)
 for(const material of [concrete,walk,asphalt,paint])wet.soak(material,{kind:'ground',mirror:ssrEnabled})
 for(const material of [fence,fixing])wet.soak(material,{kind:'metal',mirror:ssrEnabled})
 wet.soak(grass,{kind:'grass',mirror:ssrEnabled})
}
// The staircase, walls, fence and the street on top are built in dallas/spot.js.
const {roadPoint,breaks,weldModels}=createSpot({fixing,lightFrom,stepLight,paint,add,cement,hardWear,worldUV,concrete,railSteel,scene,fence,walk,streetDetails,facadeMap,facadeNormal,asphalt,canvasTexture,mergeGeometries,grass,fallenLeaf,fallenMask,soak:cap=>wet.soak(cap,{kind:'ground',mirror:ssrEnabled})})
// Grass tufts live in dallas/grass.js.
const {tuftMeshes}=createGrass({canvasTexture,rand,grassLook,qualityLevel,scene})
// ---------------------------------------------------------------- park dressing
const [stoneScan,bermudaScan]=await parkAssets
let litterMaterials
// Detailed models with distance-based detail live in dallas/lod.js.
const lod=createLod({scene,bias:{low:.45,medium:.7,ultra:1.3,cinematic:1.8}[qualityLevel.name]??1})
{
 // Trees, palms and planting live in dallas/trees.js.
 createTrees({reseed,plantNormals,windTime,sunDir,qualityLevel,canopyShade,rand,add,mergeGeometries,roadPoint,palmPack,treePack,shrubPack,lod,scene,bermudaScan,stoneScan,cement,day})
 // Street furniture and signs live in dallas/furniture.js.
 const {metalwork,lights}=createFurniture({roadPoint,canopyShade,add,mergeGeometries,scene,canvasTexture,trunkScan,streetPack,lod,day})
 lamps?.place(lights)
 // Parked cars live in dallas/cars.js.
 createCars({roadPoint,mergeGeometries,add,boxGeo,asphalt,carPack,lod,canvasTexture})
 // Gravel and weeds live in dallas/debris.js.
 createDebris({roadPoint,breaks,debrisPack,lod,windTime,sunDir,day})
 // Gum, spills and stickers live in dallas/decals.js.
 const marks=createDecals({roadPoint,canvasTexture,metalwork,lod,scene})
 console.log('Decals: '+marks.stickers+' stickers, '+marks.triangles+' triangles')
 // Cigarette ends, cans and paper live in dallas/litter.js.
 litterMaterials=createLitter({roadPoint,canvasTexture,mergeGeometries,lod})
 // The far field (city ground, tree belt, skyline) lives in dallas/far-field.js.
 createFarField({add,canvasTexture,treeline:treePack.materials.treeline.map,mergeGeometries,sky,skyLookup,day})
}

// The surrounding streets and buildings live in dallas/neighbourhood.js.
const buildingMaterials=createNeighbourhood({scene,cement,lightFrom,streetLight,streetPack,canvasTexture,mergeGeometries,lod,day})
for(const model of weldModels)lod.place(model.model,model.matrix,{limits:[5,15]})
lod.build({...carPack.materials,...palmPack.materials,...streetPack.materials,...treePack.materials,...shrubPack.materials,...debrisPack.materials,...litterMaterials,...buildingMaterials,weld:fixing},{noShadow:['glass','gravel','weed','weld','litter','building']})

// Static batching, the flock, motes and landing dust live in dallas/batching.js.
const {updateFlock,dust}=createBatching({scene,railSteel,mergeGeometries,add,available,ssrEnabled,hdrOK,qualityLevel,renderer,sunDir,windTime,day})
// Drops and wet wheel marks around the puddles live in dallas/splash.js.
const splash=wet.on?createSplash({scene,puddleAt:(x,z)=>puddleAt(x,z,surf(x,z).y),light:day.haze[0].map((v,i)=>.55*v+.65*day.haze[1][i]+(day.lamps?[.3,.29,.3][i]:0))}):null
// ---------------------------------------------------------------- riders
// A = original topsoul (exact game.js values), B = video topsoul. Same physics, same position.
const riderA=new T.Group(),riderB=new T.Group()
riderA.add(...feetA);riderB.add(...feetB)
scene.add(riderA,riderB)
const fit=TS.fitVideoContacts(feetB)
const rollingSpecs=DS.calibrateWheels(feetB)
console.log('Topsoul contact fit',fit)
window.topsoulFit=fit
function prepareContacts(rider,feet){
 return feet.map(foot=>foot.children.filter(c=>c.material?.transparent).map(mesh=>{
  const anchor=mesh.position.clone();anchor.y=.029
  const material=mesh.material=mesh.material.clone()
  material.polygonOffset=true;material.polygonOffsetFactor=-1;material.polygonOffsetUnits=-2
  rider.add(mesh)
  return {mesh,anchor,opacity:material.opacity}
 }))
}
const contactsA=prepareContacts(riderA,feetA),contactsB=prepareContacts(riderB,feetB)
// The Aeon FBX includes fitted hulls. Use them only in low-resolution
// shadow maps, after fitting the trick poses against the visible boot mesh.
if(skateMapSize){
 isolateSkates(feetA)
 isolateSkates(feetB)
}else{
 sun.shadow.camera.layers.enable(1)
 for(const foot of [...feetA,...feetB])foot.traverse(mesh=>{
  if(!mesh.isMesh||mesh.material?.transparent)return
  const hull=mesh.name.startsWith('UCX_SM_Aeon60_Body')
  if(hull){mesh.layers.set(1);mesh.visible=true}
  mesh.castShadow=hull
 })
}
const bodies=skater?new Map([
 [riderA,skater.createSkater(riderA,bodyParts)],
 [riderB,skater.createSkater(riderB,bodyParts)]
]):null

// With the skates in their own map nothing in the park's shadow map moves (leaves cast without
// wind). Draw it only when a detail level or the shadow type changes, instead of every frame.
const stillShadow=!!skateMapSize&&!bodies
sun.shadow.autoUpdate=!stillShadow
sun.shadow.needsUpdate=true
let shadowType=renderer.shadowMap.type,staleShadow=false,shadowAge=0
function refreshShadow(recast){
 // Detail levels change in bursts while rolling: collect them for 12 frames.
 staleShadow||=recast
 if(++shadowAge>=12&&staleShadow||shadowType!==renderer.shadowMap.type)sun.shadow.needsUpdate=true
 if(sun.shadow.needsUpdate){staleShadow=false;shadowAge=0}
 shadowType=renderer.shadowMap.type
}

// ---------------------------------------------------------------- state
// Presentation-only wheel inertia and take-off compression. Both run at the
// same fixed step as the simulation and are shared between the two cameras.
let wheelAngle=0,wheelRate=0,compression=0
const strideMode=params.get('stride')??localStorage.getItem('skate-stride-mode')??'video'
const stride=new DS.SkateStride(strideMode==='orig'?'orig':'video')
const wheelMotion=new DS.SkateWheelMotion(rollingSpecs)
const strideSelect=document.querySelector('#strideMode')
function selectStride(mode){
 stride.setMode(mode);if(strideSelect)strideSelect.value=stride.mode
 localStorage.setItem('skate-stride-mode',stride.mode)
}
if(strideSelect){strideSelect.value=stride.mode;strideSelect.onchange=()=>{selectStride(strideSelect.value);strideSelect.blur()}}
const keys=new Set()
let version=params.get('ver')==='orig'?'orig':'video'
const rig={mode:Number(params.get('cam')||0),init:true},{feel,addTrauma,updateFeel}=createFeel()
let compare=params.has('cmp'),slow=false,demo=null,paused=false
// The free-flight camera (F8) lives in dallas/free-camera.js.
const {fly,flyKeys}=createFlyCamera({})
let lane=0
const S={}
// Start points in path coordinates (s along the stairs, n sideways).
const starts=[
 {s:-13,n:WALL_OUT+.5,label:'Jobb korlát · fentről, kívülről'},
 {s:-13,n:-(WALL_OUT+.5),label:'Bal korlát · fentről, kívülről'},
 {s:-13,n:rails[0].n-.6,label:'Jobb korlát belülről (videó)'},
 {test:true,s:B0-1.4,n:rails[0].n,label:'Korlát teszt · ráugrás a pihenő végén'},
 {s:SB+3.4,n:1.5,heading:PI,label:'Lent · park'}
]
function reset(){
 wheelAngle=wheelRate=compression=0
 stride.reset();wheelMotion.reset()
 keys.delete('Space')
 const s=starts[lane],[x,z]=toWorld(s.s,s.n)
 Object.assign(S,{x,z,y:s.test?railTop(s.s)+.55:surf(x,z).y,heading:s.heading??phi(s.s),speed:0,vy:0,mode:'ground',
  charge:0,push:0,phase:0,brake:0,turn:0,spin:0,impact:0,flight:-1,duration:0,origin:0,
  rail:null,target:null,grindT:0,exitT:-1,exitFrom:null,pitch:0,result:'',bail:0,offset:0,lastRail:null,
  G:GR.newGrind(),fakie:!!s.fakie,fakieFromRest:!!s.fakie,takeoffFakie:false,takeoffN:s.n,takeoffS:s.s,rs:0,gdir:1,offset:{x:0,z:0},rotation:0,angle:0,startSpin:0,pendingTurn:0,approach:1,
  driveExitFrom:null,falling:false,run:null,switchT:null,switchFrom:null,queued:null,exitClip:false,spinName:'',spinOmega:0,landT:9})
 S.follow=S.heading
 if(s.test){S.speed=3.2;launch(0)}
 demo=null
 rig.init=true
}
// A fakie grind is an alley-oop. Airborne, the facing the rider will land with is takeoffFakie.
function trickName(){return GR.trickName(S.G,S.mode==='air'?S.takeoffFakie:S.fakie)}
// game.js works in rail-aligned coordinates; on the curve that is (n, heading relative to the path).
const relHeading=()=>S.heading-phi(S.mode==='grind'?S.rs:S.takeoffS)
const railCtx=rail=>rail&&{railZ:rail.n,takeoffZ:S.takeoffN,heading:relHeading(),takeoffFakie:S.takeoffFakie}
// Rail on the rider's right (+1) or left (-1) relative to travel, at takeoff.
const railSide=rail=>Math.sign(rail.n-S.takeoffN||1e-9)*Math.sign(cos(relHeading()))
// Slope angle along the rail in the direction of travel.
const railTheta=(rail,s,dir)=>atan(railSlope(s)/railStretch(rail,s)*dir)
function spinLabel(rail){
 if(!S.rotation)return ''
 const amount=Math.abs(S.rotation)===PI?'180':'360'
 // In-spin: rotating toward the rail (rail on the left → turn left).
 if(rail){
  const inspin=Math.sign(S.rotation)===railSide(rail)
  // A 180 inspin always lands alley-oop, and the "AO" in the trick name already says so.
  if(inspin&&abs(S.rotation)===PI&&S.takeoffFakie)return ''
  return amount+' '+(inspin?'Inspin':'Outspin')+' '
 }
 return (S.rotation<0?'← ':'→ ')+amount+'° '
}
function planRail(v){
 if(S.speed<1.2)return null
 const hx=cos(S.heading),hz=sin(S.heading)
 let best=null
 for(const rail of rails){
  // Like game.js planGrind: the FIRST usable point along the rail (smallest flight time),
  // not the best-matching one far down the stairs. Assist adds ≤1.5 m/s or removes ≤1.8 m/s.
  for(let s=RS+.3;s<=RE-.45;s+=.04){
   if(abs(sin(S.heading-phi(s)))>.5)continue
   const [px,pz]=railPoint(rail,s),dx=px-S.x,dz=pz-S.z
   const along=dx*hx+dz*hz,lat=-dx*hz+dz*hx
   if(along<.3||abs(lat)>1.25)continue
   const t=along/S.speed
   if(t<.14||(best&&t>=best.t))continue
   const need=(railTop(s)-.035-S.y+4.905*t*t)/t
   // arrive at or after the apex so the rider settles onto the rail from above
   if(need<=v+1.5&&need>=v-1.8&&need<6.2&&need-9.81*t<=.3)
    best={rail,s,t,need,offset:{x:-hz*lat,z:hx*lat}}
  }
 }
 return best
}
function launch(v,source='jump'){
 const drop=source==='drop'
 const wasGrind=S.mode==='grind'
 S.driveExitFrom=S.mode==='ground'&&!S.fakie&&stride.blend>0&&stride.running?footPoses('orig'):null
 if(wasGrind){
  S.exitFrom=footPoses('orig')
  S.exitFromB=footPoses('video')
  S.exitT=0
  S.exitClip=GR.usesClipPose(S.G)
  S.lastRail=S.rail
 }else S.lastRail=null
 S.queued=null;S.switchT=null
 S.mode='air'
 S.rail=null
 S.target=null
 S.origin=S.peak=S.y
 S.vy=v
 S.takeoffFakie=S.fakie
 ;[S.takeoffS,S.takeoffN]=toPath(S.x,S.z)
 S.rotation=S.angle=0
 S.falling=drop
 // A flat-ground pivot floats: the legs carry the turn, the body barely rises.
 S.pivot=source==='turn'
 S.grav=S.pivot?1.2:9.81
 if(wasGrind||source==='turn')GR.clearGrindInput(S.G)
 else if(!drop){
  const plan=planRail(v)
  if(plan){S.target=plan;S.vy=plan.need;S.offset=plan.offset;S.approach=GR.approachSide(railCtx(plan.rail))}
  GR.selectGrind(S.G,'',keys,S.fakie,railCtx(S.target?.rail))
  GR.resolvePlateGrind(S.G,railCtx(S.target?.rail))
 }
 const below=surf(S.x,S.z).y
 S.duration=S.target?S.target.t:(S.vy+sqrt(S.vy*S.vy+2*S.grav*max(S.pivot?0:.01,S.y-below)))/S.grav
 S.flight=0;S.charge=0;S.push=0;S.brake=0;S.turn=0
 if(S.pendingTurn&&!drop)startSpin(S.pendingTurn*PI)
 S.pendingTurn=0
}
function landSpin(){
 if(abs(S.rotation)!==PI)return
 S.fakie=!S.fakie
 // Rolling into fakie preserves W for propulsion until a complete stop.
 S.fakieFromRest=S.fakie&&S.speed===0
}
function lockRail(rail,s){
 const planned=!!S.target
 S.approach=GR.approachSide(railCtx(rail))
 if(!planned)GR.resolvePlateGrind(S.G,railCtx(rail))
 S.spinName=spinLabel(rail)
 keepSpin()
 scoreLock()
 landSpin()
 S.rotation=S.angle=0
 S.gdir=cos(S.heading-phi(s))>=0?1:-1
 S.mode='grind';S.rail=rail;S.rs=s;S.target=null;S.grindT=0;S.exitT=-1;S.lockS=s
 addTrauma(.22);feel.fov=min(8,feel.fov+3)
 S.heading=phi(s)+(S.gdir<0?PI:0)
 ;[S.x,S.z]=railPoint(rail,s);S.y=railTop(s)-.035
 const dirS=S.gdir,th=railTheta(rail,s,dirS)
 // keep the momentum that projects onto the rail
 S.v=max(.5,S.speed*cos(th)+S.vy*sin(th))
 S.flight=-1
 S.result=S.spinName+trickName()
}
// Video version: the spin still has speed at contact; it runs out after touchdown.
function keepSpin(){
 const T=(S.target?S.target.t:S.duration)-S.startSpin
 S.spinOmega=S.rotation&&T>.05?S.rotation*TS.spinOut/T:0
 S.landT=0
}
function videoAngle(){
 if(S.mode==='air'&&S.rotation){
  const T=(S.target?S.target.t:S.duration)
  return S.rotation*TS.spinProgress((S.flight-S.startSpin)/max(.05,T-S.startSpin))
 }
 return TS.spinSettle(S.spinOmega,S.landT)
}
// A queued half-turn belongs to one launch, even if the key was released
// during the charge or the grind. The travel heading stays unchanged.
function startSpin(rotation){
 if(S.rotation||!rotation||demo)return
 S.rotation=rotation
 S.takeoffFakie=abs(rotation)===PI?!S.fakie:S.fakie
 if(S.target)GR.resolvePlateGrind(S.G,railCtx(S.target.rail))
 S.startSpin=S.flight
 const label=spinLabel(S.target?.rail).trim()
 if(label)S.result=S.lastRail?S.result+' · '+label:label
}
function halfTurn(dir){
 if(S.mode==='air'){
  // Allow a late tap on the way out of a trick, leaving time to rotate.
  if(!S.falling&&S.duration-S.flight>=.12)startSpin(dir*PI)
 }else if(S.mode==='grind'||(S.mode==='ground'&&keys.has('Space'))){
  S.pendingTurn=S.pendingTurn===dir?0:dir
 }else if(S.mode==='ground'){
  // A pivot for a change of stance on flat ground: about 1.5 cm of lift
  // over .32 s, enough to unweight the wheels without reading as a jump.
  launch(.19,'turn')
  startSpin(dir*PI)
 }
}
// Keep the previous airborne A/D controls. A steering key that was already
// held on takeoff shouldn't block a subsequent Q/E press.
function chooseSpin(code){
 if(S.falling||S.rotation||demo||S.flight/max(.2,S.duration)>.38)return
 const full=keys.has('ShiftLeft')||keys.has('ShiftRight')
 if(!full&&code!=='KeyA'&&code!=='KeyD')return
 const dir=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
 startSpin(dir*PI*(full?2:1))
}
// game.js readChord / changeTrick: a new chord on the rail switches the grind.
function readChord(code){
 if(code==='KeyF')return {code,input:new Set()}
 if(!code.startsWith('Arrow')&&!code.startsWith('Shift')&&code!=='KeyX')return
 if(![...keys].some(k=>k.startsWith('Arrow')))return
 const input=new Set(keys)
 if(code==='ArrowLeft')input.delete('ArrowRight')
 if(code==='ArrowRight')input.delete('ArrowLeft')
 if(code==='ArrowUp')input.delete('ArrowDown')
 if(code==='ArrowDown')input.delete('ArrowUp')
 return {code,input}
}
function changeTrick(chord){
 const previous=GR.copyGrind(S.G),before=trickName()
 const from={A:footPoses('orig'),B:footPoses('video')}
 S.takeoffFakie=S.fakie
 GR.selectChord(S.G,chord,S.fakie,railCtx(S.rail))
 if(trickName()===before){Object.assign(S.G,previous);return}
 S.switchFrom=from;S.switchT=0
 if(S.run)scoreTrick()
}
function bail(text){
 S.mode='bail';S.bail=1.6;S.speed=0;S.vy=0;S.result=text
 addTrauma(.6)
 if(S.run)showBanner('Elveszett · '+runPoints(S.run))
 S.run=null
}

// ---------------------------------------------------------------- score
// Run scoring, goals and the result banner live in dallas/scoring.js.
const {scoreLock,scoreTrick,scoreGrind,bankRun,showBanner,banner,goalsDone,best:bestScore}=createScoring({S,trickName,isDemo:()=>demo,storage:localStorage})

// ---------------------------------------------------------------- input
const help=document.querySelector('#help')
function captureFlyMouse(){
 const canvas=renderer.domElement
 if(!fly.active||document.pointerLockElement===canvas||!canvas.requestPointerLock)return
 try{canvas.requestPointerLock()?.catch?.(()=>{})}catch{} // right-drag remains available
}
function releaseFlyMouse(){
 if(document.pointerLockElement===renderer.domElement)document.exitPointerLock?.()
}
function toggleFly(){
 keys.clear()
 if(fly.active){fly.active=false;fly.clear();releaseFlyMouse();rig.init=true}
 else{fly.enter(camA);captureFlyMouse()}
}
onkeydown=e=>{
 if(e.code==='F8'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
  e.preventDefault();if(!e.repeat){e.target?.blur?.();toggleFly()}return
 }
 if(e.target?.tagName==='SELECT'||e.metaKey)return
 if(fly.active&&flyKeys.has(e.code)){
  e.preventDefault()
  if(e.code==='NumpadAdd'||e.code==='NumpadSubtract'){
   if(!e.repeat)fly.adjustSpeed(e.code==='NumpadAdd'?1:-1)
  }else fly.keys.add(e.code)
  return
 }
 if(e.ctrlKey||e.altKey)return
 if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault()
 if(e.repeat)return
 if(/^Digit[1-5]$/.test(e.code)){lane=Number(e.code.slice(-1))-1;reset();return}
 if(e.code==='KeyR'){reset();return}
 if(e.code==='KeyJ'){selectStride(stride.mode==='video'?'orig':'video');return}
 if(e.code==='KeyT'){version=version==='video'?'orig':'video';rig.init=true;return}
 if(e.code==='KeyC'){compare=!compare;rig.init=true;return}
 if(e.code==='KeyK'){if(!fly.active){rig.mode=(rig.mode+1)%6;rig.init=true}return}
 if(e.code==='KeyL'){slow=!slow;return}
 if(e.code==='KeyP'){document.body.classList.toggle('clean');return}
 if(e.code==='KeyH'){document.body.classList.remove('clean');help.toggleAttribute('hidden');return}
 if(e.code==='KeyG'){document.body.classList.remove('clean');document.body.classList.toggle('goals');return}
 if(e.code==='Escape'){if(fly.active){releaseFlyMouse();fly.clear()}help.hidden=true;document.body.classList.remove('goals','clean');return}
 if(e.code==='KeyB'){startDemo();return}
 if(e.code==='Enter'){paused=!paused;keys.clear();return}
 if(fly.active||paused||demo)return
 if(e.code==='KeyQ'||e.code==='KeyE'){
  halfTurn(e.code==='KeyQ'?-1:1)
  return
 }
 if(e.code==='Space'&&S.mode==='ground')GR.clearGrindInput(S.G)
 keys.add(e.code)
 if(S.mode==='grind'){
  const chord=readChord(e.code)
  if(chord)S.queued={...chord,delay:.085}
 }else if(keys.has('Space')||S.mode==='air'){
  if(S.mode==='air')chooseSpin(e.code)
  GR.selectGrind(S.G,e.code,keys,S.fakie,railCtx(S.target?.rail))
 }
}
onkeyup=e=>{
 fly.keys.delete(e.code)
 if(!keys.delete(e.code))return
 if(fly.active||paused||e.code!=='Space'||demo)return
 if(S.mode==='ground'){S.result='Ugrás';launch(sqrt(19.62*(.22+.48*S.charge)));chooseSpin()}
 else if(S.mode==='grind')jumpOut()
}
onblur=()=>{keys.clear();fly.clear();if(!paused&&!fly.active)S.pendingTurn=0}
function jumpOut(){
 const dirS=S.gdir,th=railTheta(S.rail,S.rs,dirS)
 const v=S.v
 S.speed=v*cos(th)
 launch(v*sin(th)+sqrt(19.62*(.12+.3*S.charge)))
}
function startDemo(){
 lane=2;reset()
 demo={t:0}
}
const down=k=>demo?false:keys.has(k)
const driveKey=()=>S.fakieFromRest?'KeyS':'KeyW'
const brakeKey=()=>S.fakieFromRest?'KeyW':'KeyS'

// ---------------------------------------------------------------- simulation
function step(dt){
 if(demo){
  demo.t+=dt
  if(S.mode==='ground'&&!demo.jumped){
   // Clip: moderate roll-in on the top, pop right before the first slope.
   S.speed=min(5.4,S.speed+3*dt)
   const [ps]=toPath(S.x,S.z)
   if(ps>-2.6)S.charge=min(.5,S.charge+dt/.6)
   if(ps>-.95){
    demo.jumped=true
    // Clip: left-foot 360 inspin topsoul, right rail approached from the stairs side.
    // Chord Shift+↑+← (game.js: left-foot topsoul from this side), spin toward the rail.
    const chord=new Set(['ShiftLeft','ArrowUp','ArrowLeft'])
    GR.selectGrind(S.G,'ArrowLeft',chord,S.fakie,null)
    S.charge=min(1,S.charge+.45)
    launch(sqrt(19.62*(.22+.48*S.charge)))
    if(S.target){
     S.rotation=railSide(S.target.rail)*2*PI;S.startSpin=0
     S.result=spinLabel(S.target.rail)
    }
   }
  }
 }
 S.impact=max(0,S.impact-dt)
 S.landT+=dt
 if(S.exitT>=0)S.exitT+=dt
 const ox=S.x,oz=S.z,oy=S.y
 if(S.mode==='bail'){
  S.bail-=dt
  // fast retry: back to the start of the lane (reset also ends the demo)
  if(S.bail<=0)reset()
  return
 }
 if(S.mode==='grind'){
  S.grindT+=dt
  S.charge=down('Space')?min(1,S.charge+dt/.6):0
  if(S.switchT!==null){
   S.switchT+=dt
   if(S.switchT>=.30){S.switchT=null;S.result=S.spinName+trickName()}
  }
  if(S.queued){
   S.queued.delay-=dt
   if(S.queued.delay<=0&&S.switchT===null&&!keys.has('Space')){changeTrick(S.queued);S.queued=null}
  }
  const rail=S.rail,dirS=S.gdir,th=railTheta(rail,S.rs,dirS)
  // the real rail is long and shallow (~13.5°): a slick topsoul just about holds its speed
  const mu=down(brakeKey())?.6:.2
  S.v=max(0,S.v+dt*(-9.81*sin(th)-mu*9.81*cos(th)))
  // horizontal travel along the (possibly curved) rail → advance in s
  const s0=S.rs
  S.rs+=S.v*cos(th)*dirS*dt/railStretch(rail,S.rs)
  ;[S.x,S.z]=railPoint(rail,S.rs)
  scoreGrind(s0,S.rs)
  S.y=railTop(S.rs)-.035/cos(th)
  S.heading=phi(S.rs)+(dirS<0?PI:0)
  S.speed=S.v*cos(th)
  const end=dirS>0?S.rs>RE-.08:S.rs<RS+.08
  if(end){launch(S.v*sin(th)+.9)}
  else if(S.v<.35){launch(.4,'drop');S.speed=.3}
  return
 }
 if(S.mode==='air'){
  chooseSpin()
  S.flight+=dt
  S.vy-=S.grav*dt
  S.peak=max(S.peak,S.y)
  const touchdown=S.target?S.target.t:S.duration
  S.angle=S.rotation*smooth(S.flight,S.startSpin,touchdown)
  S.x+=S.speed*cos(S.heading)*dt
  S.z+=S.speed*sin(S.heading)*dt
  S.y+=S.vy*dt
  if(S.target){
   const t=S.target.t,e=f=>smooth(f,0,t)
   const k=e(S.flight)-e(S.flight-dt)
   S.x+=S.offset.x*k;S.z+=S.offset.z*k
  }
  // planned contact: lock exactly at the solved time (as game.js does with contactTime)
  if(S.target&&S.flight>=S.target.t-1e-6){
   lockRail(S.target.rail,S.target.s);return
  }
  // catch the rail
  const [ps,pn]=toPath(S.x,S.z),[os]=toPath(ox,oz)
  for(const rail of rails){
   if(rail===S.lastRail&&S.flight<.25)continue
   if(abs(pn-rail.n)>.3||ps<RS+.2||ps>RE-.2||S.vy>0)continue
   const top=railTop(ps)-.035
   if(oy>=railTop(os)-.035-.002&&S.y<=top){lockRail(rail,ps);return}
   // through the fence below the top tube
   if(abs(pn-rail.n)<.12&&S.y<top-.12&&S.y>line(ps)+WALL-.05&&!S.target)return bail('Bukás · fennakadtál a korláton')
  }
  const g=surf(S.x,S.z)
  if(S.y<=g.y&&S.vy<0){
   S.y=g.y
   if(g.kind==='stairs'||g.kind==='grass'||g.kind==='wall'){
    return bail(g.kind==='stairs'?'Bukás · a lépcsőn':'Bukás')
   }
   keepSpin()
   landSpin()
   if(S.lastRail&&S.result&&S.result!=='Ugrás')S.result+=' · Dallas Kink!'
   if(S.run)bankRun()
   S.rotation=S.angle=0
   S.mode='ground';S.flight=-1;S.vy=0;S.impact=.95;S.target=null
   // landing weight: a hop barely moves the camera, a drop off the kink snaps it
   if(!S.pivot)addTrauma(min(.55,.12+.22*(S.peak-S.y)))
   if(demo)demo.landed=demo.t
  }
  return
 }
 // ground
 const auto=demo&&!demo.jumped
 const loading=down('Space')||(auto&&S.charge>0)
 if(!auto)S.charge=loading?min(1,S.charge+dt/.6):0
 const braking=down(brakeKey()),drive=down(driveKey())&&!braking&&!loading&&S.impact<.78
 const ease=1-Math.exp(-9*dt)
 S.brake+=(Number(braking)*min(S.speed*3,1)-S.brake)*ease
 S.push+=(Number(drive||(auto&&S.speed<5.4))-S.push)*ease
 S.turn+=((loading?0:Number(down('KeyD'))-Number(down('KeyA')))-S.turn)*ease
 S.phase+=dt*(.54+S.speed*.018)*min(1,S.push*4)
 const stroke=S.phase%.5
 const originalForce=drive?3.9*(1-.65*S.speed/9)*(.32+1.5*sin(PI*min(1,stroke/.32))**2):0
 const videoForce=stride.advance(dt,{speed:S.speed,drive,turn:S.turn,fakie:S.fakie,loading,auto:auto&&S.speed<5.4})
 const force=S.fakie?originalForce:T.MathUtils.lerp(originalForce,videoForce,stride.blend)
 if(!auto)S.speed=min(9,max(0,S.speed+dt*(force-.21-.009*S.speed*S.speed-(braking?5.8:0))))
 if(!loading)S.heading+=S.turn*dt*(1.65-.055*S.speed)
 S.x+=S.speed*dt*cos(S.heading)
 S.z+=S.speed*dt*sin(S.heading)
 if(S.x<-40||S.x>80||abs(S.z)>45){S.x=ox;S.z=oz;S.speed=0}
 const g=surf(S.x,S.z)
 const [ps,pn]=toPath(S.x,S.z)
 const fencePost=ps>RS-.05&&ps<RE+.05&&rails.some(r=>abs(pn-r.n)<.2)
 if(g.y>S.y+.04||fencePost){S.x=ox;S.z=oz;S.speed=0}
 else if(g.y<S.y-.045)launch(0,'drop')
 else S.y=g.y
 if(S.speed===0&&S.fakie&&!S.fakieFromRest){
  // A held brake must not become a push until S is pressed again.
  keys.delete('KeyS')
  S.fakieFromRest=true
 }
 S.spin-=dt*S.speed/.029
}

// ---------------------------------------------------------------- poses
// Foot poses (stance, grinds, air, exits) live in dallas/poses.js.
const {footPoses,poseFor,rollingFloor}=createPoses({S,stride,rollingSpecs})
function updateContacts(rider,contacts,i,foot){
 const level=surf(S.x,S.z).y
 for(const {mesh,anchor,opacity} of contacts[i]){
  const c=mesh.position.copy(anchor).applyQuaternion(foot.quaternion).add(foot.position)
  const height=max(0,S.y-level+c.y-.029)
  mesh.visible=height<.09&&S.mode!=='grind'
  mesh.material.opacity=opacity*(1-smooth(height,0,.09))/(1+height*65)
  mesh.position.y=level+.0015-S.y
  mesh.rotation.set(-PI/2,foot.rotation.y,0,'YXZ')
 }
}
function placeRider(rider,feet,contacts,ver){
 rider.position.set(S.x,S.y,S.z)
 // Spin and fakie turn the rider frame; the slope pitch follows the frame's forward axis.
 const yaw=(ver==='video'?videoAngle():S.angle)+(S.fakie?PI:0)
 rider.rotation.set(0,-S.heading-yaw,S.pitch*cos(yaw),'YZX')
 for(let i=0;i<2;i++){
  TS.applyPose(feet[i],poseFor(ver,i))
  let j=0
  for(const c of feet[i].children)if(c.userData.wheel)c.rotation.z=wheelMotion.angle(i,j++,wheelAngle)
  updateContacts(rider,contacts,i,feet[i])
 }
 bodies?.get(rider)(S,feet,windTime.value,compression)
}

// ---------------------------------------------------------------- camera
// Gameplay cameras and the feel (shake/FOV) state live in dallas/camera.js.
const aimCamera=createAimCamera({S,rig,feel,params,feetOf:ver=>ver==='orig'?feetA:feetB,updateRailContact})

// Pointer lock gives unlimited mouse look. If a browser disallows it, holding
// the right mouse button over the canvas provides the same local rotation.
const flyCanvas=renderer.domElement
flyCanvas.addEventListener('mousedown',e=>{
 if(!fly.active)return
 if(e.button===0){e.preventDefault();captureFlyMouse()}
 if(e.button===2)e.preventDefault()
})
flyCanvas.addEventListener('contextmenu',e=>{if(fly.active)e.preventDefault()})
document.addEventListener('pointerlockchange',()=>{
 if(document.pointerLockElement===flyCanvas){if(!fly.active)releaseFlyMouse()}
 else if(fly.active)fly.clear()
})
document.addEventListener('mousemove',e=>{
 if(!fly.active)return
 if(document.pointerLockElement!==flyCanvas&&(!(e.buttons&2)||e.target!==flyCanvas))return
 fly.look(e.movementX*.0022,-e.movementY*.0022)
})
flyCanvas.addEventListener('wheel',e=>{
 if(!fly.active)return
 e.preventDefault();fly.adjustSpeed(-Math.sign(e.deltaY))
},{passive:false})
function viewCamera(cam,ver,dt){
 // Improve distant depth precision without clipping close free-camera views.
 const near=fly.active?.03:.12
 if(cam.near!==near){cam.near=near;cam.updateProjectionMatrix();effects.cut=true}
 if(!fly.active)return aimCamera(cam,ver,dt)
 updateRailContact(ver==='orig'?feetA:feetB)
 fly.apply(cam)
}

// ---------------------------------------------------------------- HUD
const hud=document.querySelector('#hud'),badge=document.querySelector('#badge'),speedLabel=document.querySelector('b'),meter=document.querySelector('progress')
const labels=document.querySelector('#labels')
const driveHint=document.querySelector('#driveKey'),brakeHint=document.querySelector('#brakeKey')
const stanceHint=document.querySelector('#stance')
function updateStance(){
 const drive=driveKey().slice(-1),brake=brakeKey().slice(-1)
 if(driveHint.textContent!==drive){
  driveHint.textContent=drive
  brakeHint.textContent=brake
 }
 stanceHint.hidden=!S.fakie
 if(S.fakie){
  const hint=S.mode==='grind'?`FAKIE · ${brake} fékez`:`FAKIE · ${drive} hajt · ${brake} fékez`
  if(stanceHint.textContent!==hint)stanceHint.textContent=hint
 }
}
const [scoreLive,scoreBanner,scoreBest,goalList]=document.querySelectorAll('#score>*')
function hudText(){
 if(S.mode==='bail')return S.result+' · újra…'
 if(S.mode==='grind')return S.switchT!==null?trickName()+' …':S.result
 if(S.mode==='air'&&S.target)return spinLabel(S.target.rail)+trickName()+' …'
 if(S.mode==='ground'&&S.charge)return 'Ugrás '+Math.round(S.charge*100)+'%'
 if(S.impact>0||S.mode==='air')return S.result
 return ''
}

// ---------------------------------------------------------------- loop
let resizePending=false
const fullHD=params.get('profile')==='lighting'&&params.has('1080p')
const canvasSize=new T.Vector2()
function resize(){
 const w=fullHD?1920:max(1,innerWidth),h=fullHD?1080:max(1,innerHeight),ratio=fullHD?1:qualityLevel.baseRatio()
 renderer.getSize(canvasSize)
 if(canvasSize.x!==w||canvasSize.y!==h||renderer.getPixelRatio()!==ratio){
  renderer.setDrawingBufferSize(w,h,ratio)
  renderer.getSize(canvasSize) // Use the new logical viewport in this frame, including startup.
 }
 renderer.domElement.style.width=innerWidth+'px'
 renderer.domElement.style.height=fullHD?innerWidth*9/16+'px':h+'px'
 resizePending=false
}
// A browser resize is applied immediately before a new frame, not between frames.
onresize=()=>{resizePending=true}
resize()
reset()
const dtFixed=1/120
function advance(dt){
 let t=dt
 while(t>1e-6){
  const h=min(t,dtFixed)
  step(h)
  if(bodies)compression+=(S.charge-compression)*(1-Math.exp(-h*19))
  if(S.mode==='ground')wheelRate=(S.fakie?1:-1)*S.speed/.029
  else wheelRate*=Math.exp(-h*(S.mode==='air'?1.1:4.5))
  wheelAngle=(wheelAngle+wheelRate*h)%(2*PI)
  if(S.mode!=='ground')stride.advance(h,{speed:S.speed,drive:false,ground:false,fakie:S.fakie})
  const rolling=S.mode==='ground'&&!S.fakie
  wheelMotion.advance(h,{x:S.x,y:S.y,z:S.z,heading:S.heading+S.angle+(S.fakie?PI:0),
   poses:!S.fakie&&stride.blend>0?footPoses('orig'):null,ground:rolling,mode:S.mode,blend:S.fakie?0:stride.blend,
   legacyAngle:wheelAngle,legacyRate:wheelRate,terrain:rollingFloor})
  t-=h
 }
 // smooth visual quantities that depend on the path
 const want=S.mode==='grind'?railTheta(S.rail,S.rs,S.gdir)
  :S.mode==='air'&&S.target?railTheta(S.target.rail,S.target.s,cos(S.heading-phi(S.target.s))>=0?1:-1)*smooth(S.flight,S.target.t*.3,S.target.t)
  :0
 S.pitch+=(want-S.pitch)*(1-Math.exp(-(S.mode==='grind'?16:7)*dt))
 S.follow+=(S.heading-S.follow)*(1-Math.exp(-8*dt))
}
if(params.has('clean'))document.body.classList.add('clean')
// Screenshot hook: ?pushTest=seconds holds W, then freezes at the exact
// simulation time. ?t=seconds continues to seek the Topsoul demo as before.
if(params.has('pushTest')){
 const until=T.MathUtils.clamp(Number(params.get('pushTest'))||0,0,8)
 lane=T.MathUtils.clamp(Number(params.get('lane'))||0,0,starts.length-1)
 reset();keys.add(driveKey())
 for(let t=0;t<until-1e-8;t+=dtFixed)advance(min(dtFixed,until-t))
 keys.delete(driveKey())
 windTime.value=until;rig.init=true;paused=true
 if(params.has('dbg')){
  const d=document.createElement('pre')
  d.style.cssText='position:fixed;left:8px;top:8px;background:#000b;color:white;padding:8px;z-index:9;font:12px monospace'
  d.textContent=JSON.stringify({speed:S.speed,mode:S.mode,stride:stride.mode,phase:stride.phase,active:stride.active,pose:footPoses('orig').map(p=>Object.fromEntries(Object.entries(p).map(([k,v])=>[k,+v.toFixed(3)])))},null,2)
  document.body.append(d)
 }
}else if(params.has('t')){
 if(params.has('lane')){lane=Number(params.get('lane'));reset()}else startDemo()
 const until=Number(params.get('t'))
 windTime.value=until
 for(let t=0;t<until;t+=dtFixed)advance(dtFixed)
 rig.init=true
 paused=true
 if(params.has('dbg')){const d=document.createElement('pre');d.style.cssText='position:fixed;left:8px;top:8px;font:12px monospace;background:#000c;padding:6px;margin:0;z-index:9';d.textContent=JSON.stringify({t:until,mode:S.mode,x:+S.x.toFixed(2),y:+S.y.toFixed(2),z:+S.z.toFixed(2),lockS:S.lockS&&+S.lockS.toFixed(2),rs:+S.rs.toFixed(2),v:S.v&&+S.v.toFixed(2),kmh:Math.round(S.speed*3.6),result:S.result,hud:hudText(),angle:+(S.angle*180/PI).toFixed(0),fakie:S.fakie});document.body.append(d)}
 if(params.has('fit')){const d=document.createElement('pre');d.style.cssText='position:fixed;left:8px;bottom:8px;font:11px monospace;background:#000a;padding:6px;margin:0';d.textContent=JSON.stringify(fit);document.body.append(d)}
}
// ?stats: frame rate and per-frame renderer counters (all passes, shadows included).
const stats=params.has('stats')&&{frames:0,since:performance.now(),fps:0,logged:0}
// Non-blocking GPU timer. Never infer GPU time from the capped frame interval.
function makeGpuTimer(){
 const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
 if(!ext)return null
 let active=null,ms=0,frames=0
 const queue=[]
 return {
  start(){
   if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
    while(queue.length)gl.deleteQuery(queue.pop().q)
    ms=0
   }
   while(queue.length&&gl.getQueryParameter(queue[0].q,gl.QUERY_RESULT_AVAILABLE)){
    const {q,window}=queue.shift(),sample=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6
    gl.deleteQuery(q)
    if(sample>0){
     ms=ms ? .87*ms+.13*sample : sample
     if(window){window.sum+=sample;window.count++}
    }
   }
   if(++frames>4&&queue.length<4){
    active=gl.createQuery()
    if(active)gl.beginQuery(ext.TIME_ELAPSED_EXT,active)
   }
  },
  end(){
   if(active){
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    queue.push({q:active,window:profile&&profile.mark?profile.gpu:null})
    active=null
   }
   return ms
  }
 }
}
const gpuTimer=(stats||params.has('profile'))&&makeGpuTimer()
if(stats)renderer.info.autoReset=false
// Frame cap: draw only when the target frame time has passed since the last draw.
// Callbacks arrive on the monitor's refresh, so on 240 Hz this gives 60 fps (every 4th
// refresh) and on 144 Hz 72 fps. The 20 % slack absorbs timer jitter.
// ?fps=0 turns the cap off, ?fps=120 sets another target.
const fpsTarget=Number(params.get('fps')??60),frameGap=fpsTarget>0&&!params.has('profile')?800/fpsTarget:0
// ?profile: measures on this machine what each part of the frame costs. Runs uncapped,
// switches one part off at a time for 3 s (1 s settle + 2 s measured) and lists the frame times.
const profile=params.has('profile')&&{i:-1,start:0,mark:0,frames:0,rows:[]}
const buildingMesh=lod.meshes.find(m=>m.name==='lod-building')
const leafMeshes=lod.meshes.filter(m=>/leaf$/.test(m.name))
const tests=[
 ['Alap (minden bekapcsolva)',()=>{},()=>{}],
 stillShadow?['Nap-árnyék minden képkockában',()=>{sun.shadow.autoUpdate=true},()=>{sun.shadow.autoUpdate=false}]
  :['Nap-árnyék frissítése nélkül',()=>{sun.shadow.autoUpdate=false},()=>{sun.shadow.autoUpdate=true}],
 ['Utómunka nélkül (AO, bloom, színhangolás)',()=>{postMode='none'},()=>{postMode='full'}],
 ['Bloom és színhangolás nélkül (csak AO)',()=>{postMode='ao'},()=>{postMode='full'}],
 ['Fűcsomók nélkül',()=>{for(const m of tuftMeshes)m.visible=false},()=>{for(const m of tuftMeshes)m.visible=true}],
 ['Lomb nélkül (fák, pálmák, bokrok)',()=>{for(const m of leafMeshes)m.visible=false},()=>{for(const m of leafMeshes)m.visible=true}],
 ...(buildingMesh?[['Épületrészletek nélkül',()=>{buildingMesh.visible=false},()=>{buildingMesh.visible=true}]]:[]),
 ...(roadRelief?[['Aszfalt-parallax nélkül',()=>{parallax.value=false},()=>{parallax.value=true}]]:[]),
 ...(shafts?[['Fénysugarak nélkül',()=>{shafts.enabled=false},()=>{shafts.enabled=true}]]:[]),
 ...(lamps?[['Lámpafény nélkül',()=>lamps.light(false),()=>lamps.light(true)]]:[]),
 ...(clouds.wind[1]?[['Felhőárnyék nélkül',()=>{clouds.wind[1]=0},()=>{clouds.wind[1]=day.clouds}]]:[]),
 ['Fele ennyi képpont',()=>{renderer.setPixelRatio(renderer.getPixelRatio()*.7071)},()=>resize()]
]
if(available){
 const initial=[effects.taa,effects.gi]
 const restore=()=>setEffects(...initial)
 tests.splice(1,0,...[[false,false,'MSAA'],[true,false,'MSAA + TAA'],[false,true,'MSAA + SSGI'],[true,true,'MSAA + TAA + SSGI']]
  .map(([taa,gi,name])=>[name,()=>setEffects(taa,gi),restore]))
}
if(available&&profile){
 if(params.get('profile')==='lighting')paused=true
 const initial=[effects.ssr,pcssBox.checked]
 const modes=[[false,false,'PCF + HDR'],[true,false,'SSR'],[false,true,'PCSS'],[true,true,'SSR + PCSS']]
 const rows=modes.map(([a,b,label])=>[label,()=>setLighting(a,b),()=>setLighting(...initial)])
 if(params.get('profile')==='lighting')tests.splice(0,tests.length,...rows)
 else tests.splice(1,0,...rows)
}
if(profile){if(!params.has('cam'))rig.mode=1;document.body.classList.add('clean')}
function profileStep(now){
 const P=profile
 if(P.i>=tests.length)return
 if(P.i>=0&&!P.mark){
  if(++P.warm>=10&&now-P.start>1000)P.mark=now
  return
 }
 if(P.i>=0&&now-P.mark<2000){
  P.frames++
  return
 }
 if(P.i>=0){
  P.rows.push([tests[P.i][0],P.mark?(now-P.mark)/(P.frames+1):NaN,P.gpu])
  tests[P.i][2]()
 }
 P.mark=0
 if(++P.i<tests.length){
  tests[P.i][1]();P.start=now;P.warm=0;P.frames=0;P.gpu={sum:0,count:0};return
 }
 const base=P.rows[0][1],size=renderer.getDrawingBufferSize(bufferSize)
 const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info')
 const gpu=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'GPU ismeretlen'
 console.log('Dallas GPU',gpu)
 const text='Dallas profil · '+size.x+'×'+size.y+' · ms / képkocka (kisebb = olcsóbb)\n'
  +' Kép ms    GPU ms        FPS     Beállítás\n'
  +P.rows.map(([name,ms,gpu],i)=>{
   const gpuTime=gpu.count?(gpu.sum/gpu.count).toFixed(2):'n/a'
   const diff=i&&Number.isFinite(ms-base)?'  ('+(ms-base>=0?'+':'')+(ms-base).toFixed(2)+')':''
   return (Number.isFinite(ms)?ms.toFixed(2):'n/a').padStart(7)+'   '+gpuTime.padStart(7)+'   '+(Number.isFinite(ms)?(1000/ms).toFixed(1):'–').padStart(6)+' fps   '+name+diff
  }).join('\n')
  +'\nA monitor frissítése alsó korlát: 240 Hz-en 4.17 ms alá nem megy.'
 const pre=document.createElement('pre')
 pre.style.cssText='position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);font:14px monospace;background:#000d;padding:16px;margin:0;z-index:9;user-select:text'
 pre.textContent=text
 document.body.append(pre)
 console.log(text)
}
// ?view=x,y,z,tx,ty,tz: fixed camera for screenshots of any part of the scene.
const fixedView=params.get('view')?.split(',').map(Number)
// Compile and upload everything before the loading message goes away (dallas/warm-up.js).
await warmUp({renderer,scene,camera:camA,target:!compare&&post&&hdrOK&&postMode!=='none'?hdr:null,draw(){
 camA.aspect=canvasSize.x/canvasSize.y;camA.updateProjectionMatrix()
 viewCamera(camA,version,0)
 lod.update(camA.position)
 const shown=[riderA.visible,riderB.visible]
 riderA.visible=riderB.visible=true
 renderer.setViewport(0,0,canvasSize.x,canvasSize.y)
 renderer.autoClear=true
 if(compare)renderer.render(scene,camA)
 else renderPost()
 renderer.autoClear=false
 ;[riderA.visible,riderB.visible]=shown
}}).catch(error=>console.warn('Warm-up skipped',error))
rig.init=effects.cut=true
sun.shadow.needsUpdate=true // the warm-up frame was drawn without culling
renderer.info.reset()
message.remove()
let last=performance.now()
renderer.setAnimationLoop(()=>{
 const now=performance.now()
 if(now-last<frameGap)return
 if(resizePending)resize()
 if(profile)profileStep(now)
 else if(!paused&&!compare&&post&&hdrOK&&postMode!=='none')qualityLevel.adapt(now,()=>{},min(60,fpsTarget||60))
 let dt=min(.1,(now-last)/1000)
 last=now
 if(!paused){advance(dt*(slow?.3:1));updateFeel(dt);windTime.value+=dt}
 if(fly.active)fly.update(dt)
 updateFlock(windTime.value)
 if(dust&&!wet.on)dust(S,S.impact>.84&&!S.pivot?surf(S.x,S.z).kind:null)
 if(compare||version==="orig")placeRider(riderA,feetA,contactsA,'orig')
 if(compare||version==="video")placeRider(riderB,feetB,contactsB,'video')
 if(splash&&!paused)splash.update(!compare&&version==='orig'?feetA:feetB,dt*(slow?.3:1))
 if(skateMapSize)followShadow(S.x,S.y,S.z)
 const w=canvasSize.x,h=canvasSize.y
 document.body.classList.toggle('moving',!paused&&(S.speed>1||S.mode==='air'||S.mode==='grind'))
 document.body.classList.toggle('free-camera',fly.active)
 if(gpuTimer)gpuTimer.start()
 if(compare){
  for(const m of tuftMeshes)m.visible=true
  refreshShadow(lod.update(camA.position,camB.position))
  sunVeil.value=clouds.update(camA.position,sun.shadow.matrix)
  renderer.setScissor(0,0,w,h)
  renderer.setScissorTest(true)
  renderer.clear()
  for(const [ver,x0,vw] of [['orig',0,w/2],['video',w/2,w/2]]){
   const cam=ver==='orig'?camA:camB
   cam.aspect=vw/h;cam.updateProjectionMatrix()
   viewCamera(cam,ver,paused?0:dt)
   riderA.visible=ver==='orig';riderB.visible=ver!=='orig'
   renderer.setViewport(x0,0,vw,h);renderer.setScissor(x0,0,vw,h)
   renderer.render(scene,cam)
  }
  renderer.setScissorTest(false)
  renderer.setViewport(0,0,w,h)
 }else{
  camA.aspect=w/h;camA.updateProjectionMatrix()
  viewCamera(camA,version,paused?0:dt)
  if(fixedView){camA.position.fromArray(fixedView);camA.lookAt(...fixedView.slice(3))}
  refreshShadow(lod.update(camA.position))
  sunVeil.value=clouds.update(camA.position,sun.shadow.matrix)
  riderA.visible=version==='orig';riderB.visible=!riderA.visible
  if(!profile)for(const m of tuftMeshes)m.visible=m.boundingSphere.distanceToPoint(camA.position)<qualityLevel.range
  renderer.setViewport(0,0,w,h)
  renderer.autoClear=true;renderPost();renderer.autoClear=false
 }
 const gpuMs=gpuTimer?gpuTimer.end():0
 if(params.has('still')&&params.has('t'))renderer.setAnimationLoop(null)
 rig.init=false
 updateStance()
 const turnHint=S.pendingTurn<0?' · ← 180°':S.pendingTurn>0?' · → 180°':''
 hud.textContent=hudText()+turnHint
 badge.textContent=compare?'':'Topsoul  /  '+(version==='orig'?'Eredeti':'Videó')
 labels.hidden=!compare
 speedLabel.textContent=Math.round(S.speed*3.6)
 meter.value=S.speed
 if(!paused)banner.t=max(0,banner.t-dt)
 scoreLive.textContent=S.run?runPoints(S.run)+' × '+S.run.mult.toFixed(1):''
 scoreBanner.textContent=banner.t>0?banner.text:''
 scoreBest.textContent=bestScore()?'REKORD '+bestScore():''
 goalList.textContent='Pályacélok   ·   '+goalsDone.size+' / '+goals.length+'\n'+goals.map(g=>(goalsDone.has(g.id)?'✓ ':'○ ')+g.text).join('\n')
 let statText=''
 if(stats){
  const r=renderer.info.render
  if(++stats.frames&&now-stats.since>=500){stats.fps=Math.round(stats.frames*1000/(now-stats.since));stats.frames=0;stats.since=now}
  const size=(!compare&&post&&hdrOK&&postMode!=='none')?internalSize:renderer.getDrawingBufferSize(bufferSize)
  statText=' · '+stats.fps+' fps · '+r.calls+' hívás · '+Math.round(r.triangles/1000)+'k háromszög · '+size.x+'×'+size.y
  if(++stats.logged===(params.has('still')?1:3))console.log('STATS',r.calls,r.triangles,size.x,size.y,JSON.stringify(renderer.info.memory),performance.memory?.usedJSHeapSize)
  statText+=gpuMs?' · GPU '+gpuMs.toFixed(2)+' ms / 16.67 ms':gpuTimer?' · GPU …':' · GPU n/a'
  renderer.info.reset()
 }
 const cameraText=fly.active?'Szabad kamera · '+fly.speed.toFixed(1)+' m/s'+(document.pointerLockElement===flyCanvas?'':' · Kattintás / jobb egérgomb: körbenézés'):'Kamera: '+camNames[rig.mode]+' · F8 szabad kamera'
 document.querySelector('#cam').textContent=cameraText+statText+(slow?' · lassítás 0.3×':'')+(paused?' · szünet':fly.active?' · szimuláció fut':'')+(demo?' · demó':'')
})
