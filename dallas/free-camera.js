import * as T from 'three'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Free flight camera: owns its own input, transform and velocity, never the rider state.
 */
export function createFlyCamera({}){
 // Free flight owns its own input, transform and velocity, never the rider state.
 const flyKeys=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space','ControlLeft','ControlRight',
  'ShiftLeft','ShiftRight','AltLeft','AltRight','KeyZ','Numpad8','Numpad2','Numpad4','Numpad6',
  'Numpad7','Numpad9','Numpad1','Numpad3','NumpadDivide','NumpadMultiply','NumpadAdd','NumpadSubtract'])
 const fly={
  active:false,keys:new Set(),speed:5,fov:52,
  pos:new T.Vector3(),velocity:new T.Vector3(),target:new T.Vector3(),forward:new T.Vector3(),right:new T.Vector3(),
  angles:new T.Euler(0,0,0,'YXZ'),rotation:new T.Quaternion(),
  clear(){this.keys.clear();this.velocity.set(0,0,0)},
  enter(cam){
   this.clear();this.active=true;this.pos.copy(cam.position);this.rotation.copy(cam.quaternion)
   this.angles.setFromQuaternion(cam.quaternion,'YXZ');this.fov=cam.fov
  },
  look(yaw,pitch){
   this.angles.y-=yaw
   this.angles.x=T.MathUtils.clamp(this.angles.x+pitch,-PI/2+.001,PI/2-.001)
   this.angles.z=0;this.rotation.setFromEuler(this.angles)
  },
  adjustSpeed(steps){this.speed=T.MathUtils.clamp(this.speed*1.25**steps,.25,40)},
  update(dt){
   const held=(...codes)=>Number(codes.some(code=>this.keys.has(code)))
   const yaw=held('Numpad3')-held('Numpad1'),pitch=held('NumpadDivide')-held('NumpadMultiply')
   if(yaw||pitch)this.look(yaw*1.65*dt,pitch*1.65*dt)
   const f=held('KeyW','Numpad8')-held('KeyS','Numpad2')
   const r=held('KeyD','Numpad6')-held('KeyA','Numpad4')
   const u=held('Space','KeyE','Numpad9')-held('ControlLeft','ControlRight','KeyQ','Numpad7')
   const boost=held('ShiftLeft','ShiftRight')?3:1
   const fine=held('AltLeft','AltRight','KeyZ')?.25:1
   this.forward.set(0,0,-1).applyQuaternion(this.rotation)
   this.right.set(1,0,0).applyQuaternion(this.rotation)
   this.target.copy(this.forward).multiplyScalar(f).addScaledVector(this.right,r)
   this.target.y+=u
   if(this.target.lengthSq()>1)this.target.normalize()
   this.target.multiplyScalar(this.speed*boost*fine)
   // Integrate an exponentially damped velocity using real, not simulation, time.
   const k=1-Math.exp(-12*dt)
   this.pos.addScaledVector(this.target,dt).addScaledVector(this.velocity,k/12).addScaledVector(this.target,-k/12)
   this.velocity.lerp(this.target,k)
  },
  apply(cam){
   cam.position.copy(this.pos);cam.quaternion.copy(this.rotation)
   if(cam.fov!==this.fov){cam.fov=this.fov;cam.updateProjectionMatrix()}
  }
 }
 return {fly,flyKeys}
}
