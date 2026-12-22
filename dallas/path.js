import * as T from 'three'

// Dallas Kink geometry: stair profile constants, the plan curve (path coordinates s,n <-> world x,z),
// terrain height, walkway outline and the rideable surface. Pure maths, no DOM or renderer.
const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

export const smooth=(t,a,b)=>T.MathUtils.smoothstep(t,a,b)
export const H=5.12,NA=16,NB=16,RUN=.56,LAND=2.8,RISE=H/(NA+NB)
export const STAIR_HALF=1.6,WALL_IN=1.6,WALL_OUT=1.95
export const WALL=.40,RAIL=1.10,SLOPE=RISE/RUN
export const YL=H-NA*RISE                 // landing level
export const LA=NA*RUN                    // nosing line of flight A meets the landing
export const B0=(NA-1)*RUN+LAND           // first riser of flight B
export const LB=B0+NB*RUN                 // nosing line of flight B meets the ground
export const SB=B0+(NB-1)*RUN             // last riser: bottom of the stairs
export const RS=-.9,RE=LB+.25             // rail ends: short flat at the top, a stub at the bottom
// Line through the nosings; the walls and the fence follow it.
export function line(x){
 if(x<0)return H
 if(x<LA)return H-x*SLOPE
 if(x<B0)return YL
 if(x<LB)return YL-(x-B0)*SLOPE
 return 0
}
export const kinks=[RS,0,LA,B0,LB,RE]
export function stairY(x){
 if(x<0)return H
 if(x<B0)return H-RISE*(min(NA-1,Math.floor(x/RUN))+1)
 return max(0,YL-RISE*(Math.floor((x-B0)/RUN)+1))
}
export const railTop=x=>line(x)+RAIL
export function railSlope(x){
 if(x<0||(x>=LA&&x<B0)||x>=LB)return 0
 return -SLOPE
}
// ---------------------------------------------------------------- plan curve
// Everything is laid out in path coordinates: s = distance along the stair centreline
// (downhill), n = lateral offset (+n is on the right going down). The bottom flight runs
// straight along +X past the bottom (so s = x, n = z there); going down, the whole staircase
// turns LEFT by ~18° (seen from the bottom it bends right, as in the reference photo).
export const ARC0=0,ARC1=SB,TURN=T.MathUtils.degToRad(18)
export const PS0=-45,PS1=95,PDS=.05
export function phi(s){return s>=ARC1?0:s<=ARC0?TURN:TURN*(ARC1-s)/(ARC1-ARC0)}
export const kappa=s=>s>ARC0&&s<ARC1?-TURN/(ARC1-ARC0):0
export const NP=Math.round((PS1-PS0)/PDS)+1,PX=new Float64Array(NP),PZ=new Float64Array(NP)
{
 const i1=Math.round((ARC1-PS0)/PDS)
 PX[i1]=ARC1;PZ[i1]=0
 for(let i=i1+1;i<NP;i++){PX[i]=PS0+i*PDS;PZ[i]=0}
 for(let i=i1-1;i>=0;i--){const f=phi(PS0+(i+.5)*PDS);PX[i]=PX[i+1]-PDS*cos(f);PZ[i]=PZ[i+1]-PDS*sin(f)}
}
export function centre(s){
 const u=(min(PS1,max(PS0,s))-PS0)/PDS,i=min(NP-2,Math.floor(u)),f=u-i
 return [PX[i]+(PX[i+1]-PX[i])*f,PZ[i]+(PZ[i+1]-PZ[i])*f]
}
export function toWorld(s,n){const [x,z]=centre(s),f=phi(s);return [x-n*sin(f),z+n*cos(f)]}
// Nearest point on the centreline (coarse 1 m search, then 5 cm, then along the tangent).
export function toPath(x,z){
 let best=1e18,bi=0
 for(let i=0;i<NP;i+=20){const d=(PX[i]-x)**2+(PZ[i]-z)**2;if(d<best){best=d;bi=i}}
 const lo=max(0,bi-22),hi=min(NP-1,bi+22)
 for(let i=lo;i<=hi;i++){const d=(PX[i]-x)**2+(PZ[i]-z)**2;if(d<best){best=d;bi=i}}
 const s=PS0+bi*PDS,f=phi(s),dx=x-PX[bi],dz=z-PZ[bi]
 return [s+dx*cos(f)+dz*sin(f),-dx*sin(f)+dz*cos(f)]
}
export const rails=[{n:WALL_IN+.2,name:'Jobb korlát'},{n:-(WALL_IN+.2),name:'Bal korlát'}]
export const railPoint=(rail,s)=>toWorld(s,rail.n)
// Horizontal length of the rail per unit s (outer rail is longer on the curve).
export const railStretch=(rail,s)=>1-rail.n*kappa(s)
// Far-field hill: smooth average of the slope profile around the stairs.
// park lawn sits 3 cm under the paths
export const LAWN=-.03
export const hp=s=>s<0?H-.02:T.MathUtils.lerp(H,LAWN,smooth(s,0,SB))
export const farS=[];for(let s=-30;s<=SB+40;s+=.5)farS.push([...centre(s),hp(s)])
export function farY(x,z){
 let dmin=1e18
 for(const [px,pz] of farS)dmin=min(dmin,(px-x)**2+(pz-z)**2)
 let w=0,h=0
 for(const [px,pz,y] of farS){const k=Math.exp(-((px-x)**2+(pz-z)**2-dmin)/50);w+=k;h+=k*y}
 return h/w
}
// Behind the top of the stairs the hill is a plateau; down the slope it follows the stair
// profile near the walls and a smoothed profile further out. On the inner side of the curve
// (n < 0) the projection becomes ambiguous far out, so the smooth average takes over there.
export const streetAngle=T.MathUtils.degToRad(-42.7),[streetX,streetZ]=toWorld(-1,0)
export const streetOffset=(x,z)=>sin(streetAngle)*(x-streetX)-cos(streetAngle)*(z-streetZ)
export function hillY(x,z){
 const [s,n]=toPath(x,z)
 let y=slopeY(x,z)
 // The street cuts across the hill. Raise a bank under its outer end,
 // blending back into the lawn well before reaching either rail.
 if(n<-2.4&&s>0){
  const b=streetOffset(x,z)
  const bank=smooth(b,-12,-.1)*smooth(-n,2.4,6.5)
  y=T.MathUtils.lerp(y,H-.03,bank)
 }
 // the park is flat where the paths run along the foot of the slope (not under the stairs)
 if(abs(n)<WALL_OUT+.2&&s<SB)return y
 return T.MathUtils.lerp(LAWN,y,smooth(pathDist(x,z),1.6,5))
}
export function slopeY(x,z){
 const [s,n]=toPath(x,z),an=abs(n)
 // a gentle arc (R ≈ 73 m) projects unambiguously; keep a soft fallback far out
 const inner=smooth(-n,30,40)
 if(s<-.05)return inner?T.MathUtils.lerp(H-.02,farY(x,z),inner):H-.02
 const near=an<WALL_OUT-.06&&s<LB+.01?line(s)-1.3:line(s)-.1
 let far=hp(s)
 if(n<-30)far=T.MathUtils.lerp(far,farY(x,z),smooth(-n,30,40))
 return T.MathUtils.lerp(near,far,smooth(an,3.2,7))
}
// Trace the lower walkways in the 1259 x 749 overhead reference. Register
// the last riser to the existing stair mesh, with the final flight along +X.
export const parkAngle=T.MathUtils.degToRad(21.5),parkScale=21.5  // pixels per metre
export function parkPoint(u,v){
 const dx=(u-538)/parkScale,dy=(v-380)/parkScale
 return new T.Vector2(SB+dx*cos(parkAngle)+dy*sin(parkAngle),dy*cos(parkAngle)-dx*sin(parkAngle))
}
export const walkOutline=[],walkJoints=[],entryJoints=[]
{
 // Sample each centreline by distance so the slab joints stay perpendicular
 // through the turns. Return the two edges in perimeter traversal order.
 function arm(u,v,draw){
  const line=new T.Path()
  line.moveTo(u,v)
  draw(line)
  const length=line.getLength(),left=[],right=[]
  function cross(d,half){
   const t=d/length,p=line.getPointAt(t),n=line.getTangentAt(t)
   const x=n.y*half,y=-n.x*half
   return [parkPoint(p.x+x,p.y+y),parkPoint(p.x-x,p.y-y)]
  }
  const steps=line.curves.length===1&&line.curves[0].isLineCurve?1:Math.ceil(length/14)
  for(let i=0;i<=steps;i++){
   const [a,b]=cross(length*i/steps,25)
   left.push(a);right.push(b)
  }
  for(let d=38;d<length-5;d+=48){
   const joint=cross(d,24.7)
   walkJoints.push(joint)
   if(d<155)entryJoints.push(joint)
  }
  return left.concat(right.reverse())
 }
 const ne=arm(663,370,p=>p.lineTo(1374,-226))
 const east=arm(700,447,p=>{
  p.bezierCurveTo(833,442,892,435,966,425)
  p.bezierCurveTo(1070,411,1122,435,1174,514)
  p.bezierCurveTo(1250,628,1222,718,1160,914)
 })
 const sw=arm(507,486,p=>{
  p.bezierCurveTo(429,552,341,606,296,666)
  p.bezierCurveTo(237,743,183,862,154,1036)
 })
 // Fillets around the three grass corners, with a square return flush
 // against each cheek wall. The whole junction is a single concrete slab.
 const edge=new T.Path()
 const lineTo=p=>edge.lineTo(p.x,p.y)
 const curveTo=(a,b,c)=>edge.bezierCurveTo(a.x,a.y,b.x,b.y,c.x,c.y)
 edge.moveTo(SB,-WALL_OUT)
 edge.lineTo(RE+.1,-WALL_OUT)
 curveTo(parkPoint(604,362),parkPoint(609,376),ne[0])
 ne.slice(1).forEach(lineTo)
 curveTo(parkPoint(654,410),parkPoint(662,424),east[0])
 east.slice(1).forEach(lineTo)
 curveTo(parkPoint(573,478),parkPoint(564,470),sw[0])
 sw.slice(1).forEach(lineTo)
 curveTo(parkPoint(533,431),parkPoint(535,438),new T.Vector2(RE+.1,WALL_OUT))
 edge.lineTo(SB,WALL_OUT)
 walkOutline.push(...edge.getPoints(12))
 // Expansion joints through the flared slab, following the diagonal walk.
 for(const [a,b,c,d] of [[549,416,607,366],[561,464,624,420],[607,366,624,420],
                          [624,420,661,402],[624,420,636,474],[694,423,695,471]])
  walkJoints.push([parkPoint(a,b),parkPoint(c,d)])
}
// Use exactly the rendered outline for skating, grading the lawn and
// clearing vegetation. Point-in-polygon and nearest edge in one pass.
export const walkEdges=walkOutline.map((a,i)=>{
 const b=walkOutline[(i+1)%walkOutline.length],dx=b.x-a.x,dz=b.y-a.y
 return {x:a.x,z:a.y,endZ:b.y,dx,dz,inv:1/(dx*dx+dz*dz)}
})
export function pathDist(x,z){
 let inside=false,best=Infinity
 for(const e of walkEdges){
  const u=x-e.x,v=z-e.z
  if((e.z>z)!==(e.endZ>z)&&u<v*e.dx/e.dz)inside=!inside
  const t=min(1,max(0,(u*e.dx+v*e.dz)*e.inv))
  best=min(best,(u-t*e.dx)**2+(v-t*e.dz)**2)
 }
 return inside?0:sqrt(best)
}
export const onPath=(x,z)=>pathDist(x,z)<1e-6
// Rideable surface and what it is (path coordinates for the spot, world for the park).
export function surf(x,z){
 const [s,n]=toPath(x,z),an=abs(n)
 if(s<0){
  if(s>=-1.1&&an>=WALL_IN&&an<=WALL_OUT)return {y:H+WALL,kind:'wall'}
  return {y:H,kind:s<-14?'grass':'plaza'}
 }
 if(an>=WALL_IN&&an<=WALL_OUT&&s<=RE+.1)return {y:line(s)+WALL,kind:'wall'}
 if(s<SB&&an<WALL_IN)return {y:stairY(s),kind:'stairs'}
 if(onPath(x,z))return {y:0,kind:'path'}
 if(s<SB)return {y:hillY(x,z),kind:'grass'}
 return {y:n<-20&&streetOffset(x,z)>-12?hillY(x,z):LAWN,kind:'grass'}
}

