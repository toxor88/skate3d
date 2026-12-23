import {readFileSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import * as T from 'three'
import * as GR from './grinds.js'
import * as TS from './topsoul.js'
import * as DS from './skate-stride.js'
import * as PATH from './dallas/path.js'
import * as SCORING from './dallas/scoring.js'
import * as CAMERA from './dallas/camera.js'
import * as FLY from './dallas/free-camera.js'
import * as POSES from './dallas/poses.js'
import {createLod,pickLevel} from './dallas/lod.js'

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
  'const {'+Object.keys(PATH).join(',')+'}=PATH;const {'+Object.keys(SCORING).join(',')+'}=SCORING;const {createFeel}=CAMERA;const {createFlyCamera}=FLY;const {createPoses}=POSES;',
  part('const {sin,cos,PI','// ---------------------------------------------------------------- renderer'),
  part('// ---------------------------------------------------------------- state','function updateContacts('),
  part('const dtFixed=','if(params.has(\'clean\'))'),
  'return {S,startDemo,advance,reset,driveKey,brakeKey,footPoses,onkeydown,onkeyup,onblur,camA,fly:typeof fly==="undefined"?null:fly,paused:()=>paused}'
 ].join('\n')
 return Function('T','TS','GR','DS','PATH','SCORING','CAMERA','FLY','POSES',code)(T,TS,GR,DS,PATH,SCORING,CAMERA,FLY,POSES)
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
// TRACE_OUT=file dumps both traces so a refactor can be compared frame by frame against another version.
if(process.env.TRACE_OUT)writeFileSync(process.env.TRACE_OUT,JSON.stringify([trace,videoTrace]))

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

// A Soul uses the Topsoul clip stance and animation, with the soul foot on its plate (not topside).
{
 const deg=T.MathUtils.degToRad
 const S={phase:0,mode:'grind',pivot:false,flight:0,duration:1,charge:0,impact:1,fakie:false,takeoffFakie:false,push:0,brake:0,
  turn:0,speed:5,rotation:0,approach:1,heading:0,x:0,y:0,z:0,switchT:null,switchFrom:null,grindT:.5,exitT:-1,exitFrom:null,
  target:null,G:GR.newGrind()}
 const {poseFor}=POSES.createPoses({S,stride:{blend:0},rollingSpecs:[]})
 const grindOf=(topside,extra={})=>{const G=GR.newGrind();Object.assign(G,{plateSide:1,topside},extra);return G}
 const pose=(G,ver,i,mode='grind')=>{S.G=G;S.mode=mode;return poseFor(ver,i)}
 const near=(a,b,msg)=>assert(Math.abs(a-b)<1e-9,msg+' '+a+' vs '+b)
 const top=grindOf(true),soul=grindOf(false)
 assert(GR.usesClipPose(top)&&GR.usesClipPose(soul)&&!GR.usesClipPose(grindOf(false,{mizou:true}))&&!GR.usesClipPose(grindOf(true,{mizou:true})))
 assert(GR.isSoul(soul)&&!GR.isSoul(top)&&GR.isTopsoul(top)&&!GR.isTopsoul(soul))
 for(const t of [0,.1,.5,1.2]){
  S.grindT=t
  for(const side of [0,1]){
   const a=pose(top,'video',side),b=pose(soul,'video',side),isSoulFoot=(side?-1:1)===top.plateSide
   // Topsoul is untouched: same as the clip function called directly.
   const direct=TS.videoGrind(side?-1:1,top.plateSide,1,t)
   assert.deepEqual(a,direct)
   // Same stance and motion for both feet...
   near(a.x,b.x,'x');near(a.toe,b.toe,'toe');near(a.pitch,b.pitch,'pitch')
   if(isSoulFoot){
    // ...but the Soul's plate foot is not topside: the regular Soul lean (25°) instead of the 75° topside lean.
    const regular=GR.grindPose(soul,soul.plateSide,{backwards:false,approach:1,heading:0,soulRoll:35})
    assert(Math.abs(a.roll)>deg(70)&&Math.abs(Math.abs(b.roll)-deg(35))<deg(5),'lean '+a.roll+' '+b.roll)
    near(b.z,regular.z,'z follows the Soul plate foot')
   }else{
    near(a.roll,b.roll,'front foot roll');near(a.y,b.y,'front foot y');near(a.z,b.z,'front foot z')
   }
  }
 }
 // Landing: the last frame of the air phase matches the first frame on the rail, Soul included.
 for(const G of [top,soul])for(const side of [0,1]){
  S.grindT=0;const onRail=pose(G,'video',side)
  Object.assign(S,{target:{t:1,rail:{}},flight:1,duration:1,rotation:0,startSpin:0})
  const landing=pose(G,'video',side,'air')
  S.target=null
  for(const k of ['x','y','z','roll','toe'])near(landing[k],onRail[k],'landing '+k)
 }
 // The original (game.js) version still uses the plain Soul/Topsoul poses.
 assert.deepEqual(pose(soul,'orig',0),GR.grindPose(soul,1,{backwards:false,approach:1,heading:0}))
 console.log('Soul: Topsoul stance and animation, soul foot not topside OK')
}

// Distance-based detail: levels, hysteresis, hiding and the split view.
{
 const limits=[10,30,100]
 assert.deepEqual([5,20,50,150].map(d=>pickLevel(d,limits,-1)),[0,1,2,3])
 assert.equal(pickLevel(10.3,limits,0),0);assert.equal(pickLevel(10.7,limits,0),1)
 assert.equal(pickLevel(9.7,limits,1),1);assert.equal(pickLevel(9.3,limits,1),0)
 assert.equal(pickLevel(101,limits,3),3);assert.equal(pickLevel(101,limits,0),2);assert.equal(pickLevel(5,limits,3),0)
 const box=n=>new T.BoxGeometry(1,1,1,n,1,1),scene=new T.Scene(),lod=createLod({scene})
 const model={name:'m',lods:[new Map([['a',box(4)],['b',box(1)]]),new Map([['a',box(2)]]),new Map([['a',box(1)]])]}
 for(const x of [0,50])lod.place(model,new T.Matrix4().makeTranslation(x,0,0),{limits})
 lod.build({a:new T.MeshBasicMaterial(),b:new T.MeshBasicMaterial()},{noShadow:['b']})
 const shown=()=>lod.objects.map(o=>o.parts.map(p=>p.mesh.getVisibleAt(p.id)?p.shapes.indexOf(p.mesh.getGeometryIdAt(p.id)):-1))
 lod.update(new T.Vector3())
 assert.deepEqual(shown(),[[0,0],[2,-1]])
 lod.update(new T.Vector3(),new T.Vector3(50,0,0))
 assert.deepEqual(shown(),[[0,0],[0,0]])
 lod.update(new T.Vector3(500,0,0))
 assert.deepEqual(shown(),[[-1,-1],[-1,-1]])
 assert.equal(scene.children.length,2);assert.equal(lod.meshes[1].castShadow,false)
 console.log('Detail levels: distance, hysteresis, missing parts and split view OK')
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

// Exercise the real temporal pass with a renderer double. GLSL and GPU
// timings require the separate browser run.
{
 const {makeCameraPass}=await import('./materials.js')
 const camera=new T.PerspectiveCamera(52,16/9,.03,600)
 const original=camera.projectionMatrix.clone()
 const scene=new T.Scene(),size=new T.Vector2(800,450)
 const hdr=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
 let u,jittered,copies=0,disposed=0
 const renderer={
  extensions:{has:()=>true},capabilities:{maxSamples:4},
  setRenderTarget(){},
  render(object){
   if(object===scene){
    camera.updateMatrixWorld()
    jittered=!original.equals(camera.projectionMatrix)
   }else u=object.material.uniforms
  },
  copyFramebufferToTexture(tex){
   assert.equal(tex.image.width,size.x)
   assert.equal(tex.image.height,size.y)
   assert.equal(tex.type,T.HalfFloatType)
   copies++
  }
 }
 const pass=makeCameraPass(renderer,scene,camera)
 function frame(taa,gi,cut,expected,moving=false){
  pass(hdr,size,{taa,gi,cut,rider:new T.Vector3()})
  assert.equal(u.reuse.value,expected)
  assert.equal(u.bounce.value,gi)
  assert.equal(jittered,moving)
  assert(Math.abs(u.jitter.value.x*size.x)<.3&&Math.abs(u.jitter.value.y*size.y)<.3)
  assert(original.equals(camera.projectionMatrix))
  assert(original.clone().invert().equals(camera.projectionMatrixInverse))
 }
 frame(true,true,false,false)
 u.lastImage.value.addEventListener('dispose',()=>disposed++)
 for(let i=0;i<8;i++){
  frame(true,true,false,true)
  assert(u.lastClip.value.equals(original),'static history must not drift')
 }
 camera.position.x+=.1
 frame(true,true,false,true,true)
 frame(true,true,false,true)
 frame(true,false,true,false)
 size.set(640,360)
 frame(true,false,false,false)
 assert.equal(disposed,1)
 u.lastImage.value.addEventListener('dispose',()=>disposed++)
 frame(false,true,false,false)
 assert.equal(disposed,2)
 assert.equal(u.lastImage.value,null)
 frame(false,false,false,false)
 assert.equal(copies,13)
 frame(true,true,false,false)
 console.log('Temporal history, camera cuts, resize, effect switching and disposal OK')
}

// A new canvas starts at 300x150. The very first frame must use the resized viewport.
{
 const src=readFileSync('dallas.js','utf8')
 const resizeCode=src.slice(src.indexOf('const fullHD='),src.indexOf('// A browser resize'))
 const run=Function('T','renderer','params','qualityLevel','innerWidth','innerHeight',
  'let resizePending=true; const max=Math.max;'+resizeCode+';resize();return canvasSize.toArray()')
 const size=new T.Vector2(300,150)
 const renderer={
  domElement:{style:{}},getSize:out=>out.copy(size),getPixelRatio:()=>1,
  setDrawingBufferSize:(w,h)=>size.set(w,h)
 }
 for(const [w,h,query,expected] of [
  [1920,919,'quality=high&stats=&pcss=0&ssr=0',[1920,919]],
  [960,720,'',[960,720]],
  [960,720,'profile=lighting&1080p',[1920,1080]]
 ])assert.deepEqual(run(T,renderer,new URLSearchParams(query),{baseRatio:()=>1},w,h),expected)
 console.log('Initial viewport, resize and Full HD profile OK')
}

// Exercise the bundled Three.js chunk (its comments differ from the source).
{
 const src=readFileSync('dallas.js','utf8')
 const chunk=T.ShaderChunk.shadowmap_pars_fragment
 const shaders={shadowmap_pars_fragment:chunk}
 const env=readFileSync('dallas/env.js','utf8')
 const light=readFileSync('dallas/lighting.js','utf8')
 Function('T',env.slice(env.indexOf('const chunk=T.ShaderChunk.shadowmap'),env.indexOf('const lighting=')))({ShaderChunk:shaders})
 const code=shaders.shadowmap_pars_fragment
 assert(code.includes('vec2 dallasShadowTap'))
 assert(!code.slice(code.indexOf('vec2 dallasShadowTap'),code.indexOf('shadow=1.-covered/12.')).includes('gl_FragCoord'))
 const sunDir=new T.Vector3(1,.216,.065).normalize()
 const sun=new T.DirectionalLight(),camA=new T.PerspectiveCamera(),camB=camA.clone()
 const chunks={lights_fragment_begin:T.ShaderChunk.lights_fragment_begin}
 const {detail,followShadow,isolateSkates}=Function('T','qualityLevel','sunDir','sun','camA','camB','scene','day',
  light.slice(light.indexOf('const skateMapSize='),light.indexOf('// end skate shadow rig'))+';return {detail,followShadow,isolateSkates}')(
  {...T,ShaderChunk:chunks},{samples:2,detail:0},sunDir,sun,camA,camB,new T.Scene(),{sunColor:0xffffff})
 assert.equal(detail.shadow.mapSize.x,1024)
 assert(chunks.lights_fragment_begin.includes('directionalShadowMap[ 1 ]'))
 const boot=new T.Mesh()
 boot.castShadow=true
 isolateSkates([boot])
 assert(boot.layers.test(camA.layers)&&boot.layers.test(camB.layers))
 assert(!boot.layers.test(sun.shadow.camera.layers)&&boot.layers.test(detail.shadow.camera.layers))
 assert(!new T.Mesh().layers.test(detail.shadow.camera.layers))
 let reference
 for(const d of [0,.001,.004,.015,8.4]){
  followShadow(d,1,d*.4)
  detail.updateMatrixWorld();detail.target.updateMatrixWorld()
  detail.shadow.updateMatrices(detail)
  const uv=new T.Vector3(d+.12,1.08,d*.4).applyMatrix4(detail.shadow.matrix)
  reference??=uv
  assert(uv.distanceTo(reference)<1e-10)
 }
 console.log('PCSS, separate skate shadow layer and continuous tracking OK')
}
