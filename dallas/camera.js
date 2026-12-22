import * as T from 'three'
import * as TS from '../topsoul.js'
import {H,SB,parkAngle,parkPoint,parkScale,phi,smooth,toPath,toWorld} from './path.js'

const {sin,cos,PI,max,min}=Math

export const camNames=['Követő','Lentről (videó 1. snitt)','Korlát mellől (videó 3. snitt)','Fentről (videó 4. snitt)','Áttekintés','Közeli · korcsolyák','Felülnézet','Korcsolya']

function noise(t,seed){const x=sin(t*12.9898+seed*78.233)*43758.5453;return (x-Math.floor(x))*2-1}

/** Camera feedback (trauma shake, FOV punch), driven by the real frame delta so it stays live in slow motion. */
export function createFeel(){
 const feel={trauma:0,fov:0,time:0}
 const addTrauma=a=>{feel.trauma=min(1,feel.trauma+a)}
 function updateFeel(dt){
  feel.time+=dt
  feel.trauma=max(0,feel.trauma-1.4*dt)
  feel.fov*=Math.exp(-dt/.2)
 }
 return {feel,addTrauma,updateFeel}
}

/**
 * The gameplay/verification cameras. rig = {mode, init} is shared mutable state
 * (the C key and cuts live in the input code); feetOf(ver) returns the skate meshes
 * of that version; updateRailContact(feet) refreshes the wheel/rail contact first.
 */
export function createAimCamera({S,rig,feel,params,feetOf,updateRailContact}){
 const camState={A:{pos:new T.Vector3(),look:new T.Vector3()},B:{pos:new T.Vector3(),look:new T.Vector3()}}
 return function aimCamera(cam,ver,dt){
  updateRailContact(feetOf(ver))
  const st=camState[ver==='orig'?'A':'B']
  const p=new T.Vector3(S.x,S.y,S.z)
  const onRail=S.mode==='grind'
  const squat=S.charge+(S.pivot?.2:.8)*sin(PI*min(1,(.95-S.impact)/.31))
  // The clip's rider sits in a deep squat on the rail; the original stands taller.
  const crouch=onRail?(ver==='orig'?.04:TS.video.squat*(smooth(S.grindT,0,.2)+.3*sin(PI*min(1,S.grindT/.45)))):0
  const tuck=S.mode==='air'?(S.pivot?.2:1)*sin(PI*min(1,S.flight/max(.2,S.duration))):0
  let pos,look
  if(rig.mode===0){
   const dist=(1.62+.035*S.speed+.3*tuck)*max(1,.82/cam.aspect)
   const f=S.follow
   pos=new T.Vector3(S.x-dist*cos(f),S.y+.61+.018*S.speed-.11*squat-crouch,S.z-dist*sin(f))
   // on (or heading for) a rail: slide over the stairs so the fence never sits in front of the lens
   const rail=S.mode==='grind'?S.rail:S.mode==='air'?S.target?.rail:null
   if(rail){
    const [ps]=toPath(S.x,S.z),g=phi(ps),inward=-Math.sign(rail.n)*.6
    pos.x+=-sin(g)*inward;pos.z+=cos(g)*inward
   }
   const fw=new T.Vector3(cos(S.heading),S.pitch,sin(S.heading)).normalize()
   look=p.clone().addScaledVector(fw,.7).add(new T.Vector3(0,.42-.06*squat-crouch,0))
  }else if(rig.mode===1){
   pos=new T.Vector3(SB+4.6,1.45,3.2)
   look=p.clone().add(new T.Vector3(0,.5-crouch,0))
  }else if(rig.mode===2||rig.mode===5){
   // beside the rail, on the outside: along = path direction, out = away from the stairs
   const [ps,pn]=toPath(S.x,S.z),f=phi(ps),side=pn>=0?1:-1
   const ax=cos(f),az=sin(f),ox=-sin(f)*side,oz=cos(f)*side
   if(rig.mode===2){
    pos=new T.Vector3(S.x-1.3*ax+2.3*ox,S.y+.45-crouch*.5,S.z-1.3*az+2.3*oz)
    look=p.clone().add(new T.Vector3(.35*ax,.38-crouch,.35*az))
   }else{
    const g=cos(S.heading-f)>=0?1:-1
    pos=new T.Vector3(S.x+.3*g*ax+1.05*ox,S.y+.22,S.z+.3*g*az+1.05*oz)
    look=new T.Vector3(S.x,S.y+.05,S.z)
   }
  }else if(rig.mode===7){
   // Optional skate detail view for judging the materials in the level lighting.
   const foot=feetOf(ver)[0]
   look=foot.getWorldPosition(new T.Vector3())
   look.y+=.15
   const distance=.635*max(1,1.14/cam.aspect)
   pos=look.clone().add(new T.Vector3(.095*cos(S.heading)-distance*sin(S.heading),.045,.095*sin(S.heading)+distance*cos(S.heading)))
  }else if(rig.mode===4){
   const [ox,oz]=toWorld(SB*.5,20),[lx,lz]=toWorld(SB*.45,0)
   pos=new T.Vector3(ox,15,oz)
   look=new T.Vector3(lx,2.6,lz)
  }else{
   const [,pn]=toPath(S.x,S.z),[cx,cz]=toWorld(3.2,pn>=0?3.1:-3.1)
   pos=new T.Vector3(cx,H+1.6,cz)
   look=p.clone().add(new T.Vector3(0,.4-crouch,0))
  }
  if(rig.mode===6){
   // verification only (?cam=6): top-down, north up like the satellite image.
   // World axes are the real ones rotated by 21.5° (bottom flight runs along +X here).
   const close=params.has('park'),r=-parkAngle
   const [cx,cz]=close?parkPoint(629.5,374.5).toArray():toWorld(SB*.5,0)
   const height=close?max(749,1259/cam.aspect)/(2*parkScale*Math.tan(T.MathUtils.degToRad(cam.fov/2))):90
   cam.up.set(sin(r)*1,0,-cos(r))
   cam.position.set(cx,height,cz);cam.lookAt(cx,0,cz);cam.up.set(0,1,0)
   return
  }
  const k=rig.init?1:1-Math.exp(-(rig.mode===0?9:14)*dt)
  st.pos.lerp(pos,k);st.look.lerp(look,k)
  cam.position.copy(st.pos)
  cam.lookAt(st.look)
  if(rig.mode===0){
   cam.rotateZ(-.04*S.turn*S.speed/9)
   // trauma² shake (game-feel reference), deterministic noise from accumulated time
   const shake=.36*feel.trauma*feel.trauma,f=feel.time*32
   cam.position.x+=.06*shake*noise(f,1);cam.position.y+=.06*shake*noise(f,2)
   cam.rotateZ(.035*shake*noise(f,3))
  }
  const fov=rig.mode===7?32:52+(rig.mode===0?feel.fov+3.4*smooth(S.speed,1,10):0)
  if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix()}
 }
}
