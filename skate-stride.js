// Reference-inspired aggressive inline stride. Units: metres, seconds, radians.
// In the rider frame +X is forward, +Z is right. Only the skates are animated.
// The pose targets, contact state and load can later be consumed by leg IK.
import * as T from 'three'

const {PI,sin,cos,abs,min,max,atan2,exp}=Math
const clamp=(v,a=0,b=1)=>max(a,min(b,v))
const smooth=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
const mix=(a,b,t)=>a+(b-a)*t
const damp=(dt,rate)=>1-exp(-dt*rate)
export const PUSH_END=.48
export const TOUCH_DOWN=.96
const RAD=PI/180

// 3.7–4.8, 6.5–8.2 and 17.7–19.6 s of the reference show short loaded
// lateral/rearward extensions and a distinct, heel-high return. The footage
// is monocular; the metric amplitudes and angles are rig tuning, not mocap.
export function strideProfile(speed,serial=0){
 const fast=smooth(speed,.2,5.5),cruise=smooth(speed,5,9)
 const intensity=smooth(speed,.35,5.5)
 const variation=sin(serial*2.39+.7)
 return {
  duration:mix(.51,.43,fast)+.085*cruise+.013*variation,
  // Match stride reach to the heel-lift intensity: short at low speed,
  // full extension at ~20 km/h. Keep the high-speed reach bounded.
  lateral:mix(.065,.34,intensity)+mix(.004,.013,intensity)*variation,
  rear:mix(.025,.34,intensity),
  supportTravel:mix(.35,1,intensity),
  // Keep the recovering wheels just above the surface during slow strokes.
  // Full-speed clearance and the later cruising reduction stay unchanged.
  lift:mix(.014,.125,intensity)-.022*cruise+mix(.002,.009,intensity)*variation,
  bank:mix(22,16,fast)*RAD,
  toe:mix(58,25,fast)*RAD,
  heelPush:mix(.035,.18,intensity),
  heelRecovery:mix(.14,.78,intensity),
 }
}

// A single foot pushes and returns while the opposite foot remains loaded.
// Endpoint positions match exactly; no resetting the skate in mid-air.
export function strokeSample(t,profile,active,i){
 const side=i?-1:1, u=clamp(t),arc=sin(PI*u)**2
 // Approximate normal-load shares for future leg IK: both feet at the
 // handover, then transfer to the support foot. An airborne foot has no load.
 const load=(.5-.16*smooth(u,0,.15))*(1-smooth(u,.26,PUSH_END))+.5*smooth(u,TOUCH_DOWN,1)
 if(i!==active)return {x:.031*arc*profile.supportTravel,z:-side*.038*arc*profile.supportTravel,clearance:0,
  roll:-side*.09*arc,pitch:0,contact:true,load:1-load}
 const out=smooth(u,0,PUSH_END),backX=smooth(u,.52,TOUCH_DOWN),backZ=smooth(u,.49,.94)
 const swing=clamp((u-PUSH_END)/(TOUCH_DOWN-PUSH_END)),lift=sin(PI*swing)**2
 // At 6.80–6.90 s and 18.41–18.55 s the recovering boot is
 // visibly heel-high/toe-down. Pitch peaks early, before the inward sweep.
 const toeDown=smooth(swing,0,.32)*(1-smooth(swing,.39,1))
 return {
  x:-profile.rear*(out-backX)+.032*profile.supportTravel*sin(PI*backX)**2,
  z:side*profile.lateral*(out-backZ),
  clearance:profile.lift*lift,
  roll:-side*profile.bank*(out-backZ),
  pitch:-profile.heelPush*smooth(u,.30,PUSH_END)*(1-backX)-profile.heelRecovery*toeDown,
  contact:u<=PUSH_END||u>=TOUCH_DOWN,
  load,
 }
}

const neutral=()=>({x:0,z:0,clearance:0,roll:0,pitch:0,contact:true,load:.5,toe:0})
export class SkateStride {
 constructor(mode='video'){this.reset(mode)}
 reset(mode=this.mode){
  this.mode=mode;this.blend=mode==='video'?1:0;this.serial=0
  this.active=0;this.phase=0;this.running=false
  this.profile=strideProfile(0);this.samples=[neutral(),neutral()]
  this.toes=[0,0];this.pushForce=0
 }
 setMode(mode){this.mode=mode==='orig'?'orig':'video'}
 // This method is called only by the simulation. A released drive key
 // finishes the current return, but cannot create another impulse.
 advance(dt,{speed,drive,turn=0,ground=true,fakie=false,loading=false,auto=false}){
  this.blend+=(Number(this.mode==='video')-this.blend)*damp(dt,18)
  if(abs(this.blend-Number(this.mode==='video'))<1e-5)this.blend=Number(this.mode==='video')
  if(!ground||fakie){
   this.running=false;this.phase=0;this.toes=[0,0]
   this.samples=[neutral(),neutral()];this.pushForce=0
   return 0
  }
  const want=drive||auto
  if(want&&!this.running){this.running=true;this.phase=0;this.profile=strideProfile(speed,this.serial)}
  const before=this.samples
  let force=0
  if(this.running){
   const rate=loading&&this.phase>PUSH_END?1.5:1
   const next=this.phase+dt*rate/this.profile.duration
   this.phase=min(1,next)
   // The force envelope is exactly the loaded, grounded pushing interval.
   const u=this.phase
   const envelope=smooth(u,0,.12)*(1-smooth(u,.30,PUSH_END))
   if(drive)force=8.7*(1-.65*clamp(speed/9))*envelope
   this.samples=[0,1].map(i=>strokeSample(u,this.profile,this.active,i))
   if(next>=1){
    this.active=1-this.active;this.serial++;this.phase=0
    this.profile=strideProfile(speed,this.serial)
    if(!want)this.running=false
   }
  }else this.samples=[neutral(),neutral()]
  for(let i=0;i<2;i++){
   const p=this.samples[i],old=before[i],side=i?-1:1
   // Rolling direction is derived from the skate's actual local horizontal
   // movement, including the rider's advance. The loaded skate stays aligned
   // with its trajectory, rather than being dragged sideways at a fixed yaw.
   const vx=speed+(p.x-old.x)/dt, vz=(p.z-old.z)/dt+turn*.09
   let target=clamp(-atan2(vz,max(.06,vx)),-70*RAD,70*RAD)
   if(!p.contact){
    const r=clamp((this.phase-PUSH_END)/(TOUCH_DOWN-PUSH_END))
    target=-side*this.profile.toe*(1-smooth(r,0,.83))
   }
   if(!this.running&&!want)target=0
   this.toes[i]+=(target-this.toes[i])*damp(dt,p.contact?42:25)
   p.toe=this.toes[i]
  }
  this.pushForce=force
  return force
 }
 // Original poses are kept intact; the mode crossfades position and angle
 // offsets on the ground, separately from any grind animation selection.
 pose(i,original,base,{brake=0,charge=0,fakie=false}={}){
  if(fakie||this.blend===0)return original
  const s=this.samples[i],side=i?-1:1,scale=(1-brake)*(1-.55*charge)
  const p={
   x:base.x+s.x*scale-side*.025*(1-brake),
   z:base.z+s.z*scale,
   y:base.y+s.clearance*scale,
   roll:base.roll+s.roll*scale,
   toe:base.toe+s.toe*scale+side*.045*(1-brake),
   pitch:base.pitch+s.pitch*scale,
  }
  const b=this.blend
  return {x:mix(original.x,p.x,b),y:mix(original.y,p.y,b),z:mix(original.z,p.z,b),
   roll:mix(original.roll,p.roll,b),toe:mix(original.toe,p.toe,b),pitch:mix(original.pitch,p.pitch,b)}
 }
}

// Fit rounded tyre support from the actual FBX geometry. The wheels rotate
// around local Z. A radial profile is invariant to the current wheel spin.
// It avoids a frame-rate-dependent mesh/vertex scan at runtime.
export function calibrateWheels(feet){
 const v=new T.Vector3(),m=new T.Matrix4(),inv=new T.Matrix4()
 return feet.map(foot=>{
  foot.updateMatrixWorld(true);inv.copy(foot.matrixWorld).invert()
  return foot.children.filter(w=>w.userData.wheel).map(w=>{
   const center=w.position,rows=new Map()
   let radius=0
   w.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.geometry?.attributes.position)return
    const pos=mesh.geometry.attributes.position
    m.multiplyMatrices(inv,mesh.matrixWorld)
    for(let i=0;i<pos.count;i++){
     v.fromBufferAttribute(pos,i).applyMatrix4(m).sub(center)
     const r=Math.hypot(v.x,v.y),z=Math.round(v.z*10000)/10000
     if(r>.06||abs(z)>.035)continue
     radius=max(radius,r);rows.set(z,max(rows.get(z)||0,r))
    }
   })
   if(radius<.02||radius>.045){radius=.029;rows.clear();rows.set(0,radius);rows.set(-.008,.027);rows.set(.008,.027)}
   return {x:center.x,y:center.y,z:center.z,radius,profile:[...rows]}
  })
 })
}

// Wheel support function against a horizontal plane, after YXZ rotation.
// The lowest wheel is exactly on the plane; tilted wheels don't bury the tyre.
export function tyreBottom(w,pose){
 const a=cos(pose.roll)*sin(pose.pitch),b=cos(pose.roll)*cos(pose.pitch),c=-sin(pose.roll)
 const radial=Math.hypot(a,b)
 let dy=Infinity
 for(const [z,r] of w.profile)dy=min(dy,c*z-radial*r)
 return a*w.x+b*w.y+c*w.z+dy
}
const tmpVec=new T.Vector3(),tmpEuler=new T.Euler(0,0,0,'YXZ'),tmpQ=new T.Quaternion()
function axle(w,p){
 tmpQ.setFromEuler(tmpEuler.set(p.roll,p.toe,p.pitch,'YXZ'))
 tmpVec.set(w.x,w.y,w.z).applyQuaternion(tmpQ)
 tmpVec.x+=p.x;tmpVec.y+=p.y;tmpVec.z+=p.z
 return tmpVec
}
export function fitRollingPose(p,wheels,blend=1,terrain=null){
 if(!wheels?.length||blend===0)return p
 let correction=-Infinity
 for(const w of wheels){
  const a=terrain?axle(w,p):null
  correction=max(correction,(terrain?terrain(a.x,a.z):0)-tyreBottom(w,p))
 }
 return {...p,y:p.y+correction*blend}
}

// Individual wheel rotation follows actual axle displacement projected onto
// the wheel's longitudinal direction, not the avatar's nominal speed.
// Unloaded wheels keep angular momentum and spin down gently in the air.
export class SkateWheelMotion {
 constructor(specs){this.specs=specs;this.reset()}
 reset(angle=0){
  this.wheels=this.specs.map(ws=>ws.map(()=>({angle,rate:0,previous:null})))
 }
 advance(dt,{x,y,z,heading,poses,ground,mode,blend,legacyAngle,legacyRate,terrain}){
  if(blend===0){
   for(const ws of this.wheels)for(const s of ws){
    s.angle=legacyAngle;s.rate=legacyRate;s.previous=null
   }
   return
  }
  const sh=sin(heading),ch=cos(heading)
  for(let i=0;i<2;i++){
   const p=poses[i],yaw=heading-p.toe,fx=cos(yaw),fz=sin(yaw)
   for(let j=0;j<this.specs[i].length;j++){
    const w=this.specs[i][j],s=this.wheels[i][j],a=axle(w,p)
    const wx=x+ch*a.x-sh*a.z,wz=z+sh*a.x+ch*a.z
    const floor=ground&&terrain?terrain(wx,wz):y
    const loaded=ground&&y+p.y+tyreBottom(w,p)-floor<=.006
    if(loaded&&s.previous){
     s.rate=-((wx-s.previous[0])*fx+(wz-s.previous[1])*fz)/(dt*w.radius)
    }else if(loaded)s.rate=legacyRate*.029/w.radius
    else s.rate*=exp(-dt*(mode==='grind'?4.5:1.1))
    s.rate=mix(legacyRate,s.rate,blend)
    s.angle=(s.angle+s.rate*dt)%(2*PI)
    if(s.previous){s.previous[0]=wx;s.previous[1]=wz}else s.previous=[wx,wz]
   }
  }
 }
 angle(i,j,fallback){return this.wheels[i]?.[j]?.angle??fallback}
}
