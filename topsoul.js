import * as T from 'three'

// Topsoul two ways, same rider frame as game.js:
// +X travel, +Y up, +Z right; the rider origin sits 35 mm under the rail top.
// side: +1 right skate (feet[0]), -1 left skate (feet[1]). plateSide selects the soul foot.
const {sin,cos,PI,exp}=Math
const deg=T.MathUtils.degToRad
const smooth=(t,a,b)=>T.MathUtils.smoothstep(t,a,b)

// ---------------------------------------------------------------------------
// ORIGINAL: the topsoul branch of placeGrindFoot() in game.js, rail case, verbatim values.
// soul foot: behind (x -.30), rolled 75°, frame resting on top of the tube.
// other foot: in front (x +.30), 45° toe, 30° bank.
export function originalPose(side,plateSide,dir=1){
 const soul=side===plateSide
 const x=(soul?-1:1)*.30*dir
 const roll=soul?side*deg(75):plateSide*deg(30)
 const y=soul?.0503:.0304
 const z=soul?-side*.0396:0
 const toe=soul?0:-plateSide*PI/4
 return {x,y,z,roll,toe,pitch:0}
}

// ---------------------------------------------------------------------------
// VIDEO: measured from the Dallas Kink clip (BladeFeed, 62.6 fps phone capture).
// Topsoul = the SOUL foot TRAILS in topside position, the front foot is across the rail
// in frontside. (Soul foot leading with the other foot behind would be a Sweatstance.)
//  frames 396–420  air: knees pulled up, skates in front of the hips, rear skate pre-rolled
//  frame  ~420     the front (frontside) skate touches first, the topsoul skate ~5 frames later
//  frames 428–470  deep squat, ≈ 42 cm between skate centres in the clip (widened to 50 cm) (1.3–1.5 boot lengths
//                  at frames 430/452, foreshortened by the camera angle),
//                  hand reaches down to the rear cuff; small balance corrections
//  frame  ~585     pop off the end, skates flatten before the path
// Differences to the original: same foot layout, but the stance is ~30% narrower (42 vs 60 cm),
// the front skate is turned a bit further across, and the pose moves (landing order,
// impact ring, settling, balance sway, deep squat).
export const video={
 front:.25,        // frontside skate centre ahead of the rider origin
 rear:-.25,        // topsoul skate centre behind it
 settleFrom:.285,  // stance half-width right after touchdown, settles to front/rear
 soulRoll:deg(75),
 frontToe:deg(52),
 frontRoll:deg(30),
 soulDelay:.075,   // s, the topsoul skate touches later (≈5 frames at 62.6 fps)
 squat:.17,        // m, extra camera/body drop on the rail (deep squat in the clip)
}

// Contact heights for the video pose are fitted to the actual FBX geometry at load time.
const fitted={soul:.0503,front:.0304}
export function videoFit(){return {...fitted}}

// Rail-relative static video pose.
// soulFoot ({roll,y,z}) replaces the soul foot's lean and contact point, so a Soul (not topside)
// can use the same stance and animation with the soul-plate foot on its plate instead of on top.
export function videoPose(side,plateSide,dir=1,settle=1,soulFoot=null){
 const soul=side===plateSide
 const half=T.MathUtils.lerp(video.settleFrom,video.front,settle)
 const x=(soul?-half:half)*dir
 const roll=soul?(soulFoot?soulFoot.roll:side*video.soulRoll):plateSide*video.frontRoll
 const y=soul?(soulFoot?soulFoot.y:fitted.soul):fitted.front
 const z=soul?(soulFoot?soulFoot.z:-side*.0396):0
 const toe=soul?0:-plateSide*video.frontToe
 return {x,y,z,roll,toe,pitch:0}
}

// Spin profile for the video version: the pop gives the spin its start speed, the opening of
// the legs slows it, and some rotation is left at contact (Hermite: p'(0)=1.3, p'(1)=.35).
export const spinIn=1.3,spinOut=.35
export function spinProgress(s){
 s=Math.min(1,Math.max(0,s))
 return (s**3-2*s*s+s)*spinIn+(s**3-s*s)*spinOut+(-2*s**3+3*s*s)
}
// After contact the leftover rotation runs out on the rail and eases back: starts with the
// contact angular velocity omega (rad/s), peaks at tau, returns to 0.
export function spinSettle(omega,t,tau=.12){
 return omega*t*exp(-t/tau)
}

// Time-dependent video pose on the rail. t = seconds since touchdown.
export function videoGrind(side,plateSide,dir,t,soulFoot=null){
 const soul=side===plateSide
 const settle=smooth(t,.05,.7)
 const p=videoPose(side,plateSide,dir,settle,soulFoot)
 // Impact: the front skate yaws, the topsoul skate comes down a moment later and rolls in.
 const ring=exp(-t/.22)*sin(t*2*PI*2.3)
 if(soul){
  const late=1-smooth(t,0,video.soulDelay+.14)
  p.y+=.055*late
  p.x-=.04*late*dir
  p.roll+=side*deg(5)*ring
 }else{
  p.toe-=plateSide*deg(6)*ring
 }
 // Small, slow balance corrections while sliding (from the hand-down / shoulder sway).
 const sway=smooth(t,.35,1.1)
 p.roll+=(soul?side:plateSide)*deg(soul?2.2:3)*sin(t*2*PI*1.15)*sway
 if(!soul)p.toe-=plateSide*deg(3.5)*sin(t*2*PI*1.15+1.2)*sway
 return p
}

// Air phase toward the rail. u = flight / contact time (0…1), form = how far the trick shape
// has opened (0…1; tied to the spin when there is one). Knees come up, the front skate
// reaches for the rail first, the rear skate rolls over into topside and follows.
export function videoAir(side,plateSide,dir,u,stance,form=u,soulFoot=null){
 const soul=side===plateSide
 const tuck=smooth(u,0,.25)*(1-smooth(form,.3,1))
 const target=videoPose(side,plateSide,dir,0,soulFoot)
 const p={...stance}
 // tucked: skates high, slightly ahead, close together
 p.y=stance.y+.17*tuck
 p.x=stance.x*(1-tuck*.5)+.07*tuck*dir
 p.z=stance.z*(1-.45*tuck)
 p.pitch=stance.pitch-.18*tuck
 const mix=(a,b,k)=>a+(b-a)*k
 // matches videoGrind at t=0: the rear skate is still 55 mm up and 4 cm back
 const k=soul?smooth(form,.2,1):smooth(form,0,.8)
 p.x=mix(p.x,target.x-(soul?.04*dir:0),k)
 p.y=mix(p.y,target.y+(soul?.055:0),k)
 p.z=mix(p.z,target.z,k)
 p.roll=mix(p.roll,target.roll,soul?smooth(form,.05,.9):k)
 p.toe=mix(p.toe,target.toe,k)
 p.pitch=mix(p.pitch,0,k)
 return p
}

// Leaving the rail: skates flatten and tuck for the drop (frames ~585–600).
export function videoExit(side,from,stance,t){
 const k=smooth(t,0,.24)
 const tuck=smooth(t,.06,.3)*(1-smooth(t,.4,.8))
 const mix=(a,b)=>a+(b-a)*k
 return {
  x:mix(from.x,stance.x),y:mix(from.y,stance.y)+.12*tuck,z:mix(from.z,stance.z),
  roll:mix(from.roll,stance.roll),toe:mix(from.toe,stance.toe),pitch:mix(from.pitch,stance.pitch)-.1*tuck
 }
}

export function applyPose(foot,p){
 foot.position.set(p.x,p.y,p.z)
 foot.rotation.set(p.roll,p.toe,p.pitch,'YXZ')
}

// ---------------------------------------------------------------------------
// Contact fit: lowest Y offset at which a skate in a given orientation clears a
// 33 mm rail running along X under the rider (top 35 mm above the origin).
const RAIL_R=.033,RAIL_TOP=.035
export function sampleFoot(foot){
 foot.updateMatrixWorld(true)
 const inv=foot.matrixWorld.clone().invert(),pts=[],v=new T.Vector3()
 foot.traverse(m=>{
  if(!m.isMesh||!m.visible||m.material?.transparent)return
  const pos=m.geometry.attributes.position,step=Math.max(1,Math.floor(pos.count/2500))
  const mat=new T.Matrix4().multiplyMatrices(inv,m.matrixWorld)
  for(let i=0;i<pos.count;i+=step)pts.push(v.fromBufferAttribute(pos,i).applyMatrix4(mat).clone())
 })
 return pts
}
export function clearance(points,p,yOffset=p.y){
 const q=new T.Quaternion().setFromEuler(new T.Euler(p.roll,p.toe,p.pitch,'YXZ')),v=new T.Vector3()
 let min=Infinity
 for(const s of points){
  v.copy(s).applyQuaternion(q)
  const x=v.x+p.x
  if(Math.abs(x)>1)continue
  const y=v.y+yOffset-(RAIL_TOP-RAIL_R),z=v.z+p.z
  min=Math.min(min,Math.hypot(y,z)-RAIL_R)
 }
 return min
}
function restHeight(points,p){
 let lo=-.15,hi=.35
 for(let i=0;i<40;i++){
  const mid=(lo+hi)/2
  if(clearance(points,p,mid)>=.0008)hi=mid;else lo=mid
 }
 return hi
}
// Fit the video contact heights on the real meshes. Returns a report for the console.
export function fitVideoContacts(feet){
 const pts=feet.map(sampleFoot)
 const report={}
 for(const plateSide of [1,-1]){
  for(const i of [0,1]){
   const side=i?-1:1,soul=side===plateSide
   const p=videoPose(side,plateSide,1,1)
   const y=restHeight(pts[i],p)
   const key=soul?'soul':'front'
   report[key]=(report[key]??[]).concat(y)
   const o=originalPose(side,plateSide,1)
   report['orig_'+key+'_clearance']=(report['orig_'+key+'_clearance']??[]).concat(+clearance(pts[i],o).toFixed(4))
  }
 }
 fitted.soul=Math.max(...report.soul)
 fitted.front=Math.max(...report.front)
 return {fitted:{...fitted},...report}
}
