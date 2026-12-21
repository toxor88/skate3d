import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import * as T from 'three'
import * as GR from './grinds.js'
import * as TS from './topsoul.js'
import * as DS from './skate-stride.js'

// Run the actual fixed-step Dallas simulation without a browser or WebGL.
// Use the markers to avoid loading textures and building the render scene.
function simulation(path,strideMode='orig'){
 const src=readFileSync(path,'utf8')
 function part(start,end){
  const i=src.indexOf(start),j=src.indexOf(end,i+1)
  assert(i>=0&&j>i,start)
  return src.slice(i,j)
 }
 const code=[
  'let onkeydown,onkeyup,onblur;const bodies=null,rollingSpecs=[[],[]],document={querySelector:()=>null},renderer={domElement:{}},camA=new T.PerspectiveCamera(52,1,.03,600),localStorage={getItem:()=>null,setItem:()=>{}},location={search:"?stride='+strideMode+'"};',
  part('const {sin,cos,PI','// ---------------------------------------------------------------- renderer'),
  part('// ---------------------------------------------------------------- state','function updateContacts('),
  part('let camInit=true','const camState='),
  part('const dtFixed=','if(params.has(\'clean\'))'),
  'return {S,startDemo,advance,reset,driveKey,brakeKey,footPoses,onkeydown,onkeyup,onblur,camA,fly:typeof fly==="undefined"?null:fly,paused:()=>paused}'
 ].join('\n')
 return Function('T','TS','GR','DS',code)(T,TS,GR,DS)
}
function run(path,strideMode='orig'){
 const sim=simulation(path,strideMode),trace=[]
 const {S}=sim
 const key=code=>sim.onkeydown({code,preventDefault(){}})
 const up=code=>sim.onkeyup({code})
 function tick(n){
  for(let i=0;i<n;i++){
   sim.advance(1/120)
   const frame=[S.x,S.y,S.z,S.heading,S.speed,S.angle,S.vy,S.rs,S.pitch,S.follow]
   assert(frame.every(Number.isFinite))
   trace.push([...frame,S.fakie,S.mode,S.result,sim.driveKey(),sim.brakeKey(),sim.footPoses('video'),sim.footPoses('orig')])
  }
 }
 sim.startDemo()
 tick(540)
 assert.equal(S.mode,'grind')
 assert.match(S.result,/360 Inspin .*Topsoul/)
 tick(425)
 assert.equal(S.mode,'ground')
 for(const code of ['KeyQ','KeyE']){
  key('Digit3');key('KeyW');tick(120);key(code);tick(18)
  assert.equal(S.mode,'air')
  assert.equal(Math.sign(S.angle),code==='KeyQ'?-1:1)
  tick(42)
  assert(S.fakie)
  assert.equal(sim.driveKey(),'KeyW')
  up('KeyW');key('KeyS');tick(130)
  assert.equal(S.speed,0)
  assert.equal(sim.driveKey(),'KeyS')
  up('KeyS');key('KeyS');tick(40);up('KeyS')
  assert(S.speed>0)
 }
 key('Digit1');key('Space');tick(46);key('KeyE');up('Space');tick(120)
 assert(S.fakie)
 key('Digit2');key('KeyW');key('KeyA');tick(70);up('KeyA');key('KeyD');tick(60);up('KeyD');up('KeyW')
 key('Digit4');tick(540)
 key('Digit3');key('KeyW');tick(480);up('KeyW')
 return trace
}
const trace=run('dallas.js')
if(process.argv[2])assert.deepEqual(trace,run(process.argv[2]))
console.log(trace.length,'simulation frames OK',process.argv[2]?'including baseline comparison':'')
const videoTrace=run('dallas.js','video')
console.log(videoTrace.length,'video-stride regression frames OK')

// Exercise the real key routing and camera integrator independently of WebGL.
{
 const sim=simulation('dallas.js'),{S,fly,camA}=sim
 const key=(code,mods={})=>sim.onkeydown({code,preventDefault(){},...mods})
 const up=code=>sim.onkeyup({code})
 sim.reset()
 camA.position.set(1,2,3);camA.rotation.set(.1,.2,0)
 const originalRotation=camA.quaternion.clone()
 key('F8')
 assert(fly.active)
 assert(fly.pos.equals(camA.position))
 assert(fly.rotation.equals(originalRotation))
 key('Enter')
 assert(sim.paused())
 const rider=JSON.stringify(S),start=fly.pos.clone()
 key('KeyW');key('Space');key('KeyQ');up('Space');up('KeyQ')
 for(let i=0;i<60;i++)fly.update(1/60)
 up('KeyW')
 assert(fly.pos.distanceTo(start)>3)
 assert.equal(JSON.stringify(S),rider,'free-camera inputs must not move or jump the rider')
 key('Enter');assert(!sim.paused())
 // Camera-only inputs must not accelerate the rider in a running simulation.
 key('KeyW')
 for(let i=0;i<120;i++){sim.advance(1/120);fly.update(1/120)}
 up('KeyW');assert.equal(S.speed,0)
 const beforeYaw=fly.rotation.clone()
 key('Numpad3');fly.update(.1);up('Numpad3')
 assert(fly.rotation.angleTo(beforeYaw)>.1)
 const beforePitch=fly.angles.x
 fly.look(0,.1)
 assert(fly.angles.x>beforePitch)
 fly.look(0,10)
 assert(fly.angles.x<Math.PI/2)
 fly.look(0,-fly.angles.x)
 const beforeSpeed=fly.speed
 key('NumpadAdd')
 assert(fly.speed>beforeSpeed)
 const beforeY=fly.pos.y
 sim.onblur();key('Numpad9');fly.update(.1);up('Numpad9')
 assert(fly.pos.y>beforeY)
 sim.onblur();key('ControlLeft',{ctrlKey:true});fly.update(.1);up('ControlLeft')
 assert(fly.velocity.y<0)
 fly.apply(camA)
 assert(camA.position.equals(fly.pos))
 assert(camA.quaternion.equals(fly.rotation))
 key('F8');assert(!fly.active);assert.equal(fly.keys.size,0)
 key('KeyW');sim.advance(.5);up('KeyW');assert(S.speed>0)
 key('Enter');key('Space');up('Space');assert.equal(S.mode,'ground')
 console.log('Free camera: mouse orientation, Numpad, pause, independent input and return to gameplay OK')
}

// Feed synthetic timestamps to the resolution controller. This tests policy,
// not GPU performance. Rendering and GPU resource counts are verified separately.
const {quality}=await import('./materials.js')
Object.assign(globalThis,{innerWidth:1920,innerHeight:1080,devicePixelRatio:1,document:{querySelector:()=>({})}})
for(const name of ['low','medium','high','ultra','cinematic']){
 const profile=quality(new URLSearchParams({quality:name}))
 const initial=profile.ratio()
 const canvasRatio=profile.baseRatio()
 let n=1
 for(;n<=20000;n+=40)profile.adapt(n,()=>{},60)
 assert.equal(profile.baseRatio(),canvasRatio,'adaptive resolution must not resize the visible canvas')
 if(name==='cinematic')assert.equal(profile.ratio(),initial)
 else assert(Math.abs(profile.ratio()/initial-.7)<1e-6)
 for(;n<=46000;n+=16)profile.adapt(n,()=>{},60)
 assert(Math.abs(profile.ratio()-initial)<1e-6)
 assert.equal(profile.baseRatio(),canvasRatio)
}
console.log('5 quality profiles and adaptive resolution OK')
