import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js'
import {SkateStride,SkateWheelMotion,calibrateWheels,fitRollingPose,tyreBottom,strideProfile,strokeSample,PUSH_END} from './skate-stride.js'

// Read the actual skates and wheel sockets without requiring DOM/WebGL.
function load(n){const b=readFileSync('SM_Aeon60_'+n+'.fbx');return new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')}
const wheel=load('Wheel'),feet=[load('Body_R'),load('Body_L')]
for(const foot of feet){
 foot.updateMatrixWorld(true)
 const sockets=[];foot.traverse(o=>{if(o.name.startsWith('SOCKET_Wheel'))sockets.push(o.getWorldPosition(new T.Vector3()))})
 for(const pos of sockets){const w=wheel.clone();w.position.copy(pos);w.userData.wheel=true;foot.add(w)}
}
const specs=calibrateWheels(feet)
assert(specs.every(ws=>ws.length===4&&ws.every(w=>Math.abs(w.radius-.029)<.00001&&w.profile.length>3)))
const base=i=>({x:i?-.068:.068,y:0,z:i?-.109:.109,roll:0,toe:0,pitch:0})
const poses=d=>[0,1].map(i=>fitRollingPose(d.pose(i,base(i),base(i)),specs[i]))
const clearance=(p,i)=>Math.min(...specs[i].map(w=>p.y+tyreBottom(w,p)))
for(const speed of [0,.5,2,4.5,7,9]){
 const d=new SkateStride(),wheelMotion=new SkateWheelMotion(specs),seen=new Set();let x=0,lift=0,peakForce=0,prev=null
 const dt=1/120
 for(let n=0;n<600;n++){
  const force=d.advance(dt,{speed,drive:true});x+=speed*dt
  const p=poses(d),contacts=p.map(clearance)
  assert(Math.abs(d.samples[0].load+d.samples[1].load-1)<1e-10)
  assert(d.samples.every(f=>f.contact||f.load===0),'airborne foot has load')
  assert(contacts.every(h=>h>=-1e-10),'tyre penetrates flat ground')
  assert(Math.min(...contacts)<1e-8,'both skates are flying')
  if(force>1e-8){assert(d.samples[d.active].contact);assert(contacts[d.active]<1e-8)}
  if(prev)assert(p.every((v,i)=>Math.hypot(v.x-prev[i].x,v.y-prev[i].y,v.z-prev[i].z)<.055),'pose discontinuity')
  prev=p;lift=Math.max(lift,...contacts);peakForce=Math.max(peakForce,force);seen.add(d.active)
  wheelMotion.advance(dt,{x,y:0,z:0,heading:0,poses:p,ground:true,mode:'ground',blend:1,legacyAngle:0,legacyRate:-speed/.029,terrain:()=>0})
  assert(wheelMotion.wheels.flat().every(w=>Number.isFinite(w.angle)&&Number.isFinite(w.rate)))
 }
 assert.equal(seen.size,2);assert(lift>.01);assert(peakForce>0)
 if(speed<=.5)assert(lift<.025,'slow return lifts too high')
 if(speed>=4.5)assert(lift>.09,'fast return loses its clearance')
 for(let n=0;n<90;n++){assert.equal(d.advance(dt,{speed,drive:false}),0)}
 assert(!d.running);assert(poses(d).every((p,i)=>Math.abs(clearance(p,i))<1e-8))
 assert.equal(d.advance(dt,{speed,drive:true,ground:false}),0)
 assert.equal(d.advance(dt,{speed,drive:true,fakie:true}),0)
 console.log('speed',speed,'m/s: peak clearance',lift.toFixed(3),'m, peak acceleration',peakForce.toFixed(2),'m/s2')
}
// All cycle endpoints match, including left/right handover.
// Slow strides keep the sole almost flat; fast strides reach the reference pitch.
const heelPeaks=[0,1,2,3,4,5.5,9].map(speed=>Math.max(...Array.from({length:201},(_,i)=>-strokeSample(i/200,strideProfile(speed),0,0).pitch)))
assert(heelPeaks[0]<.20&&heelPeaks[2]<.40&&heelPeaks[5]>.85)
assert(heelPeaks.every((peak,i)=>!i||peak>=heelPeaks[i-1]))
console.log('Heel pitch by speed (degrees):',heelPeaks.map(r=>Math.round(r*180/Math.PI)))
// The same speed curve controls outward and rearward extension.
const reaches=[0,1,2,3,4,5.5,9].map(speed=>strokeSample(PUSH_END,strideProfile(speed,0),0,0))
assert(reaches[0].z<.08&&Math.abs(reaches[0].x)<.04)
assert(reaches[5].z>.32&&Math.abs(reaches[5].x)>.32)
assert(reaches.every((p,i)=>!i||(p.z>=reaches[i-1].z&&Math.abs(p.x)>=Math.abs(reaches[i-1].x))))
console.log('Stride reach by speed (side/back cm):',reaches.map(p=>[Math.round(p.z*100),Math.round(-p.x*100)]))
// Reduced vertical lift uses the same intensity curve; the original fast
// recovery height is retained, with a small reduction at cruising speed.
const liftPeaks=[0,1,2,3,4,5.5,9].map(speed=>strokeSample((PUSH_END+.96)/2,strideProfile(speed,0),0,0).clearance)
assert(liftPeaks[0]<.02&&liftPeaks[1]<.03&&liftPeaks[5]>.12)
assert(liftPeaks.slice(0,6).every((p,i)=>!i||p>=liftPeaks[i-1]))
console.log('Vertical clearance by speed (cm):',liftPeaks.map(p=>+(p*100).toFixed(1)))
for(let serial=0;serial<12;serial++)for(let i=0;i<2;i++){
 const pr=strideProfile(3,serial)
 for(const t of [0,1]){const p=strokeSample(t,pr,serial%2,i);assert(Math.hypot(p.x,p.z,p.clearance)<1e-9)}
}
// Actual tyre angular speed: uninterrupted straight rolling at 4 m/s.
const ws=new SkateWheelMotion(specs),p=[0,1].map(i=>fitRollingPose(base(i),specs[i]))
for(let n=0;n<120;n++)ws.advance(1/120,{x:n*4/120,y:0,z:0,heading:0,poses:p,ground:true,mode:'ground',blend:1,legacyAngle:0,legacyRate:-4/.029,terrain:()=>0})
for(let i=0;i<2;i++)for(let j=0;j<4;j++)assert(Math.abs(ws.wheels[i][j].rate+4/specs[i][j].radius)<1e-8)
const before=ws.wheels[0][0].rate
ws.advance(1/120,{x:4,y:1,z:0,heading:0,poses:p,ground:false,mode:'air',blend:1,legacyAngle:0,legacyRate:0})
assert(Math.abs(ws.wheels[0][0].rate)<Math.abs(before))
// Selecting original returns the exact existing pose; crossfade is continuous.
const d=new SkateStride('orig');for(let i=0;i<2;i++)assert.deepEqual(d.pose(i,base(i),base(i)),base(i))
d.setMode('video');d.advance(1/120,{speed:2,drive:true});assert(d.blend>0&&d.blend<1)
d.setMode('orig');for(let i=0;i<120;i++)d.advance(1/120,{speed:2,drive:false});assert.equal(d.blend,0)
// Equal elapsed time, two physics step sizes: no frame-count based motion.
function run(h){const motion=new SkateStride();let speed=0,x=0;for(let t=0;t<3-1e-9;t+=h){const f=motion.advance(h,{speed,drive:true});speed=Math.max(0,Math.min(9,speed+h*(f-.21-.009*speed*speed)));x+=speed*h}return {speed,x}}
const a=run(1/120),b=run(1/240);assert(Math.abs(a.speed-b.speed)<.15);assert(Math.abs(a.x-b.x)<.2)
console.log('8 FBX tyre profiles, grounded impulse, alternating contact, stop/restart, wheel inertia, mode switch and time-step checks OK',a,b)
