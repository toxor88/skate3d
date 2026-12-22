import * as T from 'three'
import {smooth,surf} from './path.js'
import * as TS from '../topsoul.js'
import * as GR from '../grinds.js'
import * as DS from '../skate-stride.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Foot poses for every state of the rider: the rolling stance (push, brake, turn),
 * the grind/air/exit poses of the original and the video Topsoul, and the blends between them.
 * Pure functions of the shared state S; nothing here touches the scene.
 */
export function createPoses({S,stride,rollingSpecs}){
 const deg=T.MathUtils.degToRad
 // Capture the pose at the physics step that starts a transition. A frame
 // may contain several steps, or no previous draw at all when seeking a demo.
 function footPoses(ver){return [poseFor(ver,0),poseFor(ver,1)]}
 function stance(i,allowPush=true){
  const side=i?-1:1,t=(S.phase+i*.5)%1
  const tuck=S.mode==='air'?(S.pivot?.2:1)*sin(PI*min(1,S.flight/max(.2,S.duration))):0
  const squat=S.charge+(S.pivot?.2:.8)*sin(PI*min(1,(.95-S.impact)/.31))
  const ground=S.mode==='ground'
  const effort=allowPush&&ground&&!S.fakie?S.push*(1-S.brake):0
  const out=smooth(t,0,.32),back=smooth(t,.32,.5)
  const stride=effort*(out-back),lift=effort*4*back*(1-back),weight=effort*sin(2*PI*t),glide=1-effort
  const p={
   x:side*(.068*glide-.045*S.turn-.27*S.brake)-.40*stride+side*.048*tuck,
   y:.023*lift+(.045+.02*side)*tuck,
   z:side*(.109+.064*weight+.302*stride-.063*S.brake+.036*squat-.022*tuck),
   roll:(S.fakie?-.32:.32)*S.turn*min(1,S.speed/5)*(1-S.brake)-side*.23*stride,
   toe:-side*(.06*glide+deg(45)*stride)+.12*S.turn*(1-S.brake)-(i?.06:1.47)*S.brake,
   pitch:-.035*lift-.13*tuck
  }
  if(S.pivot&&S.mode==='air'&&side*S.rotation>0){
   // The skate on the inside of a pivot stays on its front wheel (axle
   // .1388 m ahead, .029 m up); only the heel comes off the ground.
   const a=-.14*sin(PI*min(1,S.flight/max(.2,S.duration)))
   p.pitch=a
   p.y=-max(0,S.y-surf(S.x,S.z).y)+.029*(1-cos(a))-.1388*sin(a)
  }
  if(S.fakie&&ground){
   // game.js: backward C-cuts, toe in on the outward sweep, toe out on recovery.
   const drive=S.push*(1-S.brake),u=2*PI*min(t,.5),arc=drive*sin(u)**2
   p.z+=side*(.22*arc+.045*drive*sin(2*PI*t))
   p.x+=.075*arc
   p.toe+=side*(.06*drive+.38*drive*sin(2*u))
   p.roll-=side*.18*arc
  }
  return p
 }
 const mixPose=(a,b,k)=>{const o={};for(const n in a)o[n]=a[n]+(b[n]-a[n])*k;return o}
 // Drive style is independent of the existing Topsoul A/B selector.
 function rollingFloor(x,z){
  const h=surf(x,z).y
  return abs(h-S.y)<=.055?h:S.y
 }
 function rollingStance(i){
  const original=stance(i)
  if(S.mode==='ground'&&!S.fakie&&stride.blend>0){
   const p=stride.pose(i,original,stance(i,false),S)
   // Fit each tyre against the local rideable surface, not the boot origin.
   const ch=cos(S.heading),sh=sin(S.heading)
   return DS.fitRollingPose(p,rollingSpecs[i],stride.blend,(x,z)=>rollingFloor(S.x+ch*x-sh*z,S.z+sh*x+ch*z)-S.y)
  }
  if(S.mode==='air'&&S.driveExitFrom&&S.flight<.12)
   return mixPose(S.driveExitFrom[i],original,smooth(S.flight,0,.12))
  return original
 }
 // Lean of the Soul's soul foot in the clip animation: resting on top of the pipe, between the plate
 // hook (25°) and the topside 75°.
 const SOUL_CLIP_ROLL=35
 // Original = game.js pose for every trick. Video = the clip-based Topsoul.
 function poseFor(ver,i){
  const side=i?-1:1,st=rollingStance(i)
  const backwards=S.mode==='grind'?S.fakie:S.takeoffFakie
  // The rider is already turned around in fakie: the stance is the forward one (dir 1).
  const dir=1
  const ctx={backwards,approach:S.approach,heading:S.heading}
  const video=ver==='video'&&GR.usesClipPose(S.G)
  // A Soul uses the Topsoul stance and animation, but its soul foot is not topside: take that foot's
  // lean and contact point from the regular Soul pose.
  const soulFoot=video&&GR.isSoul(S.G)?GR.grindPose(S.G,S.G.plateSide,{...ctx,soulRoll:SOUL_CLIP_ROLL}):null
  const plate=S.G.plateSide
  if(S.mode==='grind'){
   let p=video?TS.videoGrind(side,plate,dir,S.grindT,soulFoot):GR.grindPose(S.G,side,ctx)
   if(S.switchT!==null&&S.switchFrom){
    // game.js blendSwitch: ease between the two grinds, lift the moving skate on an arc.
    const from=S.switchFrom[ver==='orig'?'A':'B'][i],t=S.switchT/.30
    const ease=smooth(t,0,1),arc=4*t*(1-t)
    const travel=Math.hypot(p.x-from.x,p.y-from.y,p.z-from.z),turn=Math.abs(p.toe-from.toe)+Math.abs(p.roll-from.roll)
    p=mixPose(from,p,ease)
    p.y+=arc*min(.16,travel*.27+turn*.038)
    if(p.x*from.x<-.01)p.z+=side*.125*arc
   }
   return p
  }
  if(S.mode==='air'&&S.target){
   if(video){
    const u=min(1,S.flight/S.target.t)
    // the trick shape opens over the last ~160Â° of the spin (or the last 60 % of the flight)
    const form=S.rotation
     ?T.MathUtils.clamp((TS.spinProgress((S.flight-S.startSpin)/max(.05,S.target.t-S.startSpin))-.55)/.45,0,1)
     :T.MathUtils.clamp((u-.4)/.6,0,1)
    return TS.videoAir(side,plate,dir,u,st,form,soulFoot)
   }
   // game.js: blend = smoothstep(flight, contactTime*.4, contactTime)
   return mixPose(st,GR.grindPose(S.G,side,ctx),smooth(S.flight,S.target.t*.4,S.target.t))
  }
  if(S.exitT>=0&&S.exitFrom){
   const from=(ver==='orig'?S.exitFrom:S.exitFromB)[i]
   if(ver==='video'&&S.exitClip){
    // A drop from the lower rail can end before the clip's tuck does.
    // Unfold over the final 35 cm so the wheels reach the path on contact.
    if(S.exitT<.7&&S.mode==='air'){
     const clearance=S.y-surf(S.x,S.z).y
     return mixPose(st,TS.videoExit(side,from,st,S.exitT),smooth(clearance,0,.35))
    }
   }else{
    // game.js: ease out of the locked pose over 0.16 s
    const keep=1-smooth(S.exitT,0,.16)
    if(keep>0)return mixPose(st,from,keep)
   }
  }
  return st
 }
 return {footPoses,poseFor,rollingFloor}
}
