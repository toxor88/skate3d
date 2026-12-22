import * as T from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
import {loadSkates} from './scene.js'
import {railFinish,makeCameraPass,getAbrasion,quality,wearField,motes,landingDust} from './materials.js'
import * as TS from './topsoul.js'
import * as GR from './grinds.js'
import * as DS from './skate-stride.js'

// Dallas Kink, La Mesita Park (8855 Dallas St, La Mesa, CA). Metres.
// Measured from satellite imagery (Esri World Imagery, ~12.5 cm/px) and the reference photo:
//  - one long, gently curving staircase, ~25 m along its centreline, turning ~18° (left going down)
//  - upper and lower flight equal (16 + 16 risers), 2.8 m landing in the middle (a bit shorter than the satellite length, by request); deep park steps (~0.56 m)
//  - ~3.2 m wide between concrete cheek walls, fence on the walls: top tube + 4 bars
//  - Dallas St passes the top at ~60° to the stairs
// Profile: street → short flat rail → flight A → landing → flight B → park path.
const {sin,cos,PI,max,min,abs,sqrt,atan}=Math
let roadPoint            // (along, across) on the top street -> world [x,z]; set where the street is built
const smooth=(t,a,b)=>T.MathUtils.smoothstep(t,a,b)
const params=new URLSearchParams(location.search)
const H=5.12,NA=16,NB=16,RUN=.56,LAND=2.8,RISE=H/(NA+NB)
const STAIR_HALF=1.6,WALL_IN=1.6,WALL_OUT=1.95
const WALL=.40,RAIL=1.10,SLOPE=RISE/RUN
const YL=H-NA*RISE                 // landing level
const LA=NA*RUN                    // nosing line of flight A meets the landing
const B0=(NA-1)*RUN+LAND           // first riser of flight B
const LB=B0+NB*RUN                 // nosing line of flight B meets the ground
const SB=B0+(NB-1)*RUN             // last riser: bottom of the stairs
const RS=-.9,RE=LB+.25             // rail ends: short flat at the top, a stub at the bottom
// Line through the nosings; the walls and the fence follow it.
function line(x){
 if(x<0)return H
 if(x<LA)return H-x*SLOPE
 if(x<B0)return YL
 if(x<LB)return YL-(x-B0)*SLOPE
 return 0
}
const kinks=[RS,0,LA,B0,LB,RE]
function stairY(x){
 if(x<0)return H
 if(x<B0)return H-RISE*(min(NA-1,Math.floor(x/RUN))+1)
 return max(0,YL-RISE*(Math.floor((x-B0)/RUN)+1))
}
const railTop=x=>line(x)+RAIL
function railSlope(x){
 if(x<0||(x>=LA&&x<B0)||x>=LB)return 0
 return -SLOPE
}
// ---------------------------------------------------------------- plan curve
// Everything is laid out in path coordinates: s = distance along the stair centreline
// (downhill), n = lateral offset (+n is on the right going down). The bottom flight runs
// straight along +X past the bottom (so s = x, n = z there); going down, the whole staircase
// turns LEFT by ~18° (seen from the bottom it bends right, as in the reference photo).
const ARC0=0,ARC1=SB,TURN=T.MathUtils.degToRad(18)
const PS0=-45,PS1=95,PDS=.05
function phi(s){return s>=ARC1?0:s<=ARC0?TURN:TURN*(ARC1-s)/(ARC1-ARC0)}
const kappa=s=>s>ARC0&&s<ARC1?-TURN/(ARC1-ARC0):0
const NP=Math.round((PS1-PS0)/PDS)+1,PX=new Float64Array(NP),PZ=new Float64Array(NP)
{
 const i1=Math.round((ARC1-PS0)/PDS)
 PX[i1]=ARC1;PZ[i1]=0
 for(let i=i1+1;i<NP;i++){PX[i]=PS0+i*PDS;PZ[i]=0}
 for(let i=i1-1;i>=0;i--){const f=phi(PS0+(i+.5)*PDS);PX[i]=PX[i+1]-PDS*cos(f);PZ[i]=PZ[i+1]-PDS*sin(f)}
}
function centre(s){
 const u=(min(PS1,max(PS0,s))-PS0)/PDS,i=min(NP-2,Math.floor(u)),f=u-i
 return [PX[i]+(PX[i+1]-PX[i])*f,PZ[i]+(PZ[i+1]-PZ[i])*f]
}
function toWorld(s,n){const [x,z]=centre(s),f=phi(s);return [x-n*sin(f),z+n*cos(f)]}
// Nearest point on the centreline (coarse 1 m search, then 5 cm, then along the tangent).
function toPath(x,z){
 let best=1e18,bi=0
 for(let i=0;i<NP;i+=20){const d=(PX[i]-x)**2+(PZ[i]-z)**2;if(d<best){best=d;bi=i}}
 const lo=max(0,bi-22),hi=min(NP-1,bi+22)
 for(let i=lo;i<=hi;i++){const d=(PX[i]-x)**2+(PZ[i]-z)**2;if(d<best){best=d;bi=i}}
 const s=PS0+bi*PDS,f=phi(s),dx=x-PX[bi],dz=z-PZ[bi]
 return [s+dx*cos(f)+dz*sin(f),-dx*sin(f)+dz*cos(f)]
}
const rails=[{n:WALL_IN+.2,name:'Jobb korlát'},{n:-(WALL_IN+.2),name:'Bal korlát'}]
const railPoint=(rail,s)=>toWorld(s,rail.n)
// Horizontal length of the rail per unit s (outer rail is longer on the curve).
const railStretch=(rail,s)=>1-rail.n*kappa(s)
// Far-field hill: smooth average of the slope profile around the stairs.
// park lawn sits 3 cm under the paths
const LAWN=-.03
const hp=s=>s<0?H-.02:T.MathUtils.lerp(H,LAWN,smooth(s,0,SB))
const farS=[];for(let s=-30;s<=SB+40;s+=.5)farS.push([...centre(s),hp(s)])
function farY(x,z){
 let dmin=1e18
 for(const [px,pz] of farS)dmin=min(dmin,(px-x)**2+(pz-z)**2)
 let w=0,h=0
 for(const [px,pz,y] of farS){const k=Math.exp(-((px-x)**2+(pz-z)**2-dmin)/50);w+=k;h+=k*y}
 return h/w
}
// Behind the top of the stairs the hill is a plateau; down the slope it follows the stair
// profile near the walls and a smoothed profile further out. On the inner side of the curve
// (n < 0) the projection becomes ambiguous far out, so the smooth average takes over there.
const streetAngle=T.MathUtils.degToRad(-42.7),[streetX,streetZ]=toWorld(-1,0)
const streetOffset=(x,z)=>sin(streetAngle)*(x-streetX)-cos(streetAngle)*(z-streetZ)
function hillY(x,z){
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
function slopeY(x,z){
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
const parkAngle=T.MathUtils.degToRad(21.5),parkScale=21.5  // pixels per metre
function parkPoint(u,v){
 const dx=(u-538)/parkScale,dy=(v-380)/parkScale
 return new T.Vector2(SB+dx*cos(parkAngle)+dy*sin(parkAngle),dy*cos(parkAngle)-dx*sin(parkAngle))
}
const walkOutline=[],walkJoints=[],entryJoints=[]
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
const walkEdges=walkOutline.map((a,i)=>{
 const b=walkOutline[(i+1)%walkOutline.length],dx=b.x-a.x,dz=b.y-a.y
 return {x:a.x,z:a.y,endZ:b.y,dx,dz,inv:1/(dx*dx+dz*dz)}
})
function pathDist(x,z){
 let inside=false,best=Infinity
 for(const e of walkEdges){
  const u=x-e.x,v=z-e.z
  if((e.z>z)!==(e.endZ>z)&&u<v*e.dx/e.dz)inside=!inside
  const t=min(1,max(0,(u*e.dx+v*e.dz)*e.inv))
  best=min(best,(u-t*e.dx)**2+(v-t*e.dz)**2)
 }
 return inside?0:sqrt(best)
}
const onPath=(x,z)=>pathDist(x,z)<1e-6
// Rideable surface and what it is (path coordinates for the spot, world for the park).
function surf(x,z){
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

// ---------------------------------------------------------------- renderer
const qualityLevel=quality(params)
// Retain the last presented frame between capped animation callbacks.
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
document.body.append(renderer.domElement)
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=1.04
renderer.autoClear=false
const scene=new T.Scene()
const camA=new T.PerspectiveCamera(52,1,.12,600),camB=camA.clone()
const message=document.querySelector('main')
// Single view: depth-based contact shading + vignette (same pass as the MACBA level).
const post=qualityLevel.ao?makeCameraPass(renderer,scene,camA,qualityLevel):null
// Then HDR bloom (bright sky, sun glints on the rail) and a late-afternoon grade:
// calmer greens, warm highlights, cool shadows, a touch more contrast.
const hdrOK=renderer.extensions.has('EXT_color_buffer_float')
const effects={taa:false,gi:false,cut:true,rider:new T.Vector3()}
const available=hdrOK&&!!qualityLevel.samples&&!params.has('cmp')&&!['ao','none'].includes(params.get('post'))
const effectMenu=document.createElement('select')
effectMenu.id='effects'
effectMenu.title='Temporális élsimítás és képernyőtérből számolt indirekt fény'
effectMenu.setAttribute('aria-label',effectMenu.title)
for(const [value,title] of [['both','MSAA + TAA + SSGI'],['taa','MSAA + TAA'],['gi','MSAA + SSGI'],['off','MSAA']]){
 effectMenu.add(new Option(title,value))
}
function setEffects(taa,gi){
 effects.taa=available&&taa
 effects.gi=available&&gi
 effects.cut=true
 effectMenu.value=effects.taa?(effects.gi?'both':'taa'):(effects.gi?'gi':'off')
}
setEffects(params.get('taa')!=='0',params.get('gi')!=='0')
if(available){
 document.querySelector('header').append(effectMenu)
 effectMenu.onchange=()=>{
  const mode=effectMenu.value
  setEffects(mode==='both'||mode==='taa',mode==='both'||mode==='gi')
  const url=new URL(location.href)
  url.searchParams.set('taa',Number(effects.taa))
  url.searchParams.set('gi',Number(effects.gi))
  history.replaceState(null,'',url)
  effectMenu.blur()
 }
}
// BasicShadowMap exposes unfiltered depth. Keep the hardware PCF path intact
// when disabled. Dallas uses only orthographic directional shadow cameras.
const chunk=T.ShaderChunk.shadowmap_pars_fragment
const basic=/float depth = texture2D\( shadowMap, shadowCoord.xy \).r;[\s\S]*?#endif/
const basicBranch=chunk.lastIndexOf('float getShadow(',chunk.search(basic))
if(!basic.test(chunk)||basicBranch<0)throw Error('Three.js shadow shader changed')
// Interpolate comparison results, never raw depths across silhouettes.
// Return covered fraction and its weighted blocker distance together.
const shadowFilter=`
 vec2 dallasShadowTap(sampler2D depths,vec2 uv,vec2 size,float receiver){
  vec2 p=uv*size-.5;
  vec2 f=fract(p);
  vec2 centre=(floor(p)+.5)/size;
  vec2 stepUV=1./size;
  vec4 gap=receiver-vec4(
   textureLod(depths,centre,0.).r,
   textureLod(depths,centre+vec2(stepUV.x,0.),0.).r,
   textureLod(depths,centre+vec2(0.,stepUV.y),0.).r,
   textureLod(depths,centre+stepUV,0.).r);
  vec4 weights=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
  vec4 covered=weights*smoothstep(vec4(0.),vec4(.00004),gap);
  return vec2(dot(covered,vec4(1.)),dot(covered,gap));
 }
`
T.ShaderChunk.shadowmap_pars_fragment=chunk.slice(0,basicBranch)+shadowFilter+chunk.slice(basicBranch).replace(basic,`
 float receiver=shadowCoord.z;
 bool closeMap=shadowRadius<1.5;
 vec2 span=closeMap?vec2(3.2):vec2(48.,44.);
 float depthRange=closeMap?15.9:89.;
 vec2 texel=1./shadowMapSize;
 float search=closeMap?.012:.087;
 // Fixed orientation in light space, independent of screen pixels and TAA.
 vec2 dir=vec2(1.,0.);
 mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
 vec2 blockers=vec2(0.);
 for(int i=0;i<8;i++){
  float r=float(i)/7.;
  blockers+=dallasShadowTap(shadowMap,shadowCoord.xy+dir*r*r*search/span,shadowMapSize,receiver);
  dir=turn*dir;
 }
 if(blockers.x>0.){
  float separation=depthRange*blockers.y/max(blockers.x,.25);
  vec2 radius=min(vec2(search)/span,.6*texel+separation*.009/span);
  float covered=0.;
  for(int i=0;i<12;i++){
   vec2 offset=dir*sqrt((float(i)+.5)/12.)*radius;
   covered+=dallasShadowTap(shadowMap,shadowCoord.xy+offset,shadowMapSize,receiver).x;
   dir=turn*dir;
  }
  shadow=1.-covered/12.;
 }
`)
// A fixed PCF disk also keeps the default path independent of screen noise.
T.ShaderChunk.shadowmap_pars_fragment=T.ShaderChunk.shadowmap_pars_fragment.replace(
 'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;', 'float phi = 0.785398;')
const lighting=document.createElement('div')
lighting.id='lighting'
const ssrEnabled={value:false}
function toggle(name,title,enabled){
 const label=document.createElement('label'),input=document.createElement('input')
 input.type='checkbox'
 input.disabled=!enabled
 label.title=title
 label.append(input,name.toUpperCase())
 lighting.append(label)
 input.onchange=()=>{
  setLighting(ssrBox.checked,pcssBox.checked)
  const url=new URL(location.href)
  url.searchParams.set(name,Number(input.checked))
  history.replaceState(null,'',url)
  input.blur()
 }
 return input
}
const ssrBox=toggle('ssr',available?'Valós idejű tükröződések':'Magas vagy jobb minőség és HDR utómunka szükséges',available)
const pcssBox=toggle('pcss','Távolsággal lágyuló árnyékok',true)
function setLighting(ssr,pcss){
 ssrEnabled.value=effects.ssr=ssrBox.checked=available&&ssr
 pcssBox.checked=pcss
 effects.cut=true
 const type=pcss?T.BasicShadowMap:T.PCFShadowMap
 renderer.shadowMap.type=type
}
setLighting(params.get('ssr')==='1',params.get('pcss')==='1')
document.querySelector('header').append(lighting)
const hdr=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
const bloom=new UnrealBloomPass(new T.Vector2(1,1),.145,.55,1.24)
// Limit the energy dispersed by sharp metal highlights without clipping the HDR scene.
const bright=bloom.materialHighPassFilter
bright.fragmentShader=bright.fragmentShader.replace('float v = luminance( texel.xyz );',`
 float v=luminance(texel.xyz);
 texel.rgb*=4./(4.+v);
`)
const gradeQuad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
 uniforms:{image:{value:hdr.texture}},
 vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:`
  uniform sampler2D image;
  varying vec2 coord;
  void main(){
   gl_FragColor=vec4(texture2D(image,coord).rgb,1.);
   #include <tonemapping_fragment>
   vec3 g=clamp(gl_FragColor.rgb,0.,1.);
   float l=dot(g,vec3(.2126,.7152,.0722));
   g=mix(vec3(l),g,.935);
   g*=mix(vec3(.895,.99,1.12),vec3(1.018,1.005,.982),smoothstep(.025,.55,l));
   vec3 s=sqrt(g);
   g=mix(s,s*s*(3.-2.*s),.10);
   gl_FragColor.rgb=g*g+vec3(.001,.0015,.002)*(1.-l);
   #include <colorspace_fragment>
  }`,
 depthTest:false,depthWrite:false
}))
gradeQuad.frustumCulled=false
const screenCam=new T.OrthographicCamera(-1,1,1,-1,0,1),bufferSize=new T.Vector2(),internalSize=new T.Vector2()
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
 effects.cut=effects.cut||camInit
 effects.rider.set(S.x,S.y+.14,S.z)
 post(hdr,internalSize,effects)
 effects.cut=false
 bloom.render(renderer,null,hdr,0,false)
 renderer.setRenderTarget(null)
 renderer.render(gradeQuad,screenCam)
}
message.textContent='Dallas Kink · betöltés…'

const tex=new T.TextureLoader()
const aniso=min(qualityLevel.aniso,renderer.capabilities.getMaxAnisotropy())
function repeat(t,srgb){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=aniso;if(srgb)t.colorSpace=T.SRGBColorSpace;return t}
// Source scans are measured in metres per tile. The packed ARM map stores
// occlusion in red and roughness in green. All data maps stay in linear space.
async function scan(name,metres,packed=false){
 const load=async key=>{
  const t=repeat(await tex.loadAsync('./assets/'+name+'_'+key+'_1k.jpg'),key==='Diffuse')
  t.repeat.setScalar(1/metres)
  return t
 }
 const [map,normalMap,arm]=await Promise.all([load('Diffuse'),load('nor_gl'),packed?load('arm'):null])
 return arm?{map,normalMap,roughnessMap:arm,aoMap:arm,aoMapIntensity:.7}:{map,normalMap}
}
// Leave the optional full-body rig dormant until the character pass.
const showBody=false
const skater=showBody?await import('./dallas-rider.js'):null
// The visibility table is indexed by the FBX position buffer, independent
// of material groups and shared by the demo and the live skates.
async function litSkates(){
 const [pair,table]=await Promise.all([loadSkates(),new T.ImageLoader().loadAsync('./assets/aeon_visibility.jpg')])
 const canvas=document.createElement('canvas')
 canvas.width=table.width;canvas.height=table.height
 const ctx=canvas.getContext('2d')
 ctx.drawImage(table,0,0)
 const data=ctx.getImageData(0,0,canvas.width,canvas.height).data
 const slots={SM_Aeon60_Body_R:[0,157020],SM_Aeon60_Body_L:[157020,157020],SM_Aeon60_Wheel:[314040,5376]}
 for(const foot of pair)foot.traverse(mesh=>{
  const slot=slots[mesh.name],g=mesh.geometry
  if(!slot||!g||g.hasAttribute('visibilityAO'))return
  const [offset,count]=slot
  const values=new Uint8Array(g.attributes.position.count).fill(255)
  if(values.length===count)for(let i=0;i<count;i++)values[i]=data[(offset+i)*4]
  g.setAttribute('visibilityAO',new T.BufferAttribute(values,1,true))
 })
 return pair
}
function shadeRecesses(mat){
 const finish=mat.onBeforeCompile
 const cacheKey=mat.customProgramCacheKey()
 mat.customProgramCacheKey=()=>'boot-visibility-'+mat.name+cacheKey
 mat.onBeforeCompile=(sh,renderer)=>{
  finish.call(mat,sh,renderer)
  sh.vertexShader='attribute float visibilityAO; varying float exposureAO;\n'+sh.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nexposureAO=visibilityAO;')
  sh.fragmentShader='varying float exposureAO;\n'+sh.fragmentShader.replace('#include <aomap_fragment>',`
   #include <aomap_fragment>
   float access=clamp(exposureAO,0.,1.);
   reflectedLight.indirectDiffuse*=mix(.16,1.,access);
   reflectedLight.indirectSpecular*=mix(.27,1.,access);
   // A narrow dirt line collects at the base of recessed hardware.
   reflectedLight.directDiffuse*=mix(.77,1.,smoothstep(.07,.7,access));
  `)
 }
}
const skates=litSkates()
// The small mesh bundle is embedded by bake-dallas-park.mjs. Textures stay cacheable.
async function parkLibrary(){
 const raw=atob(document.getElementById('parkMeshes').textContent)
 const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0))
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
 const data=await new Response(stream).json()
 const parser=new T.BufferGeometryLoader()
 async function asset(i,id,keys){
  const maps=await Promise.all(keys.map(async key=>{
   const t=await tex.loadAsync('./assets/'+id+'_'+key+'_1k.jpg')
   t.flipY=false
   t.anisotropy=min(4,aniso)
   if(key==='diff')t.colorSpace=T.SRGBColorSpace
   return t
  }))
  return [parser.parse({data:data[i]}),...maps]
 }
 return Promise.all([
  asset(0,'rock_09',['diff','nor_gl','arm']),
  asset(1,'shrub_02',['diff','alpha']),
  qualityLevel.samples?asset(2,'grass_bermuda_01',['diff','alpha']):null
 ])
}
const parkAssets=parkLibrary().catch(e=>{console.warn('Park scan fallback',e);return []})
// Static incident light from the actual park. Standard materials share Three's
// prefiltered environment cache. Low keeps the existing sky-only path.
async function localLight(name){
 if(qualityLevel.name==='low')return null
 try{
  const map=await new HDRLoader().loadAsync('./assets/dallas_'+name+'.hdr')
  map.mapping=T.EquirectangularReflectionMapping
  return map
 }catch(error){console.warn('Local lighting unavailable',name,error);return null}
}
const probes=Promise.all([localLight('rail'),localLight('street')])
const [sky,cement,road,turf,facadeMap,facadeNormal,feetA,feetB,trunkScan,palmScan,leafPhoto,leafMask,fallenLeaf,fallenMask,bodyParts]=await Promise.all([
 new HDRLoader().loadAsync('./assets/qwantani_sunset_puresky_hdri_2k.hdr'),
 scan('brushed_concrete',2.5,true),scan('asphalt_02',3.3,true),scan('leafy_grass',2),
 tex.loadAsync('./assets/concrete_tile_facade_Diffuse.jpg'),tex.loadAsync('./assets/concrete_tile_facade_nor_gl.jpg'),
 skates,skates.then(pair=>pair.map(foot=>foot.clone())),scan('eucalyptus_bark',1),scan('palm_bark',1),
 tex.loadAsync('./assets/jacaranda_tree_leaves_diff_1k.jpg'),
 tex.loadAsync('./assets/jacaranda_tree_leaves_alpha_1k.jpg'),
 tex.loadAsync('./assets/island_tree_01_leaves_diff_1k.jpg'),tex.loadAsync('./assets/island_tree_01_leaves_alpha_1k.jpg'),skater?.anatomy()
]).catch(e=>{message.textContent='A pálya betöltése nem sikerült.';throw e})
sky.mapping=T.EquirectangularReflectionMapping
const [stepLight,streetLight]=await probes
function lightFrom(mat,map,intensity){
 if(map){mat.envMap=map;mat.envMapIntensity=intensity}
 return mat
}
fallenLeaf.colorSpace=T.SRGBColorSpace
fallenLeaf.anisotropy=fallenMask.anisotropy=aniso
// Dallas skate finish. All masks use the FBX's local Z-up coordinates in mm.
// Reuse one seamless, irregular knit print on the collar and tongue.
const linerPrint=canvasTexture(256,256,(g,w,h)=>{
 const tile=g.createImageData(w,h),cells=14,tau=2*PI
 const jitter=i=>{const a=sin(i*37.27+12.71)*43758.5453;return a-Math.floor(a)}
 const points=Array.from({length:cells*cells},(_,i)=>[.06+.88*jitter(2*i),.06+.88*jitter(2*i+1)])
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/w,v=y/h
  const a=u*cells+.39*sin(tau*(u+3*v))+.12*cos(tau*(5*u-7*v))
  const b=v*cells+.32*cos(tau*(4*u-v))+.11*sin(tau*(7*u+6*v))
  const ix=Math.floor(a),iy=Math.floor(b)
  let d1=9,d2=9
  for(let j=iy-1;j<=iy+1;j++)for(let i=ix-1;i<=ix+1;i++){
   const [dx,dy]=points[(j+cells)%cells*cells+(i+cells)%cells]
   const d=(i+dx-a)**2+(j+dy-b)**2
   if(d<d1){d2=d1;d1=d}else if(d<d2)d2=d
  }
  const ridge=1-smooth(sqrt(d2)-sqrt(d1),.065,.23)
  const yarn=4*sin(tau*(x+y)/4)+6*jitter(y*w+x)
  const k=4*(y*w+x)
  tile.data[k]=19+51*ridge+yarn
  tile.data[k+1]=24+57*ridge+yarn
  tile.data[k+2]=38+68*ridge+yarn
  tile.data[k+3]=255
 }
 g.putImageData(tile,0,0)
})
const linerTag=canvasTexture(128,64,g=>{
 g.fillStyle='#15141b'
 g.fillRect(0,0,128,64)
 g.fillStyle='#fa4944'
 g.font='900 33px Arial'
 g.fillText('MY',8,29)
 g.fillText('FIT',8,56)
 g.fillRect(70,7,50,50)
 g.fillStyle='#241824'
 g.beginPath();g.moveTo(96,10);g.lineTo(114,39);g.lineTo(80,39);g.fill()
 g.fillRect(80,43,34,6)
})
const framePrint=canvasTexture(256,64,g=>{
 g.fillStyle='white'
 g.font='bold italic 60px Arial'
 g.textAlign='center'
 for(let i=0;i<4;i++)g.fillText('AEON'[i],32+64*i,54,34)
})
function skateFinish(m,random){
 const sole=m.name==='Frame',wheel=m.name==='Wheel_Urethane',cuff=m.name==='Cuff'
 const liner=m.name==='Liner'
 if(m.name==='Metal'){
  m.metalness=.39
  m.envMapIntensity=.32
  // Leave the sockets dark, with rubbed finish on the exposed axle rims.
  m.onBeforeCompile=sh=>{
   sh.vertexShader='varying vec3 boltP;\n'+sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nboltP=position*1000.;')
   sh.fragmentShader='varying vec3 boltP;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    if(boltP.z<40.){
     float x=abs(boltP.x);
     float radius=length(vec2(x-(x>100.?138.75:68.8),boltP.z-29.));
     diffuseColor.rgb*=.22+.78*smoothstep(1.95,2.4,radius);
     diffuseColor.rgb+=vec3(.11,.106,.1)*smoothstep(6.6,7.8,radius);
    }
   `)
  }
  m.customProgramCacheKey=()=>'dallas-axles'
  return
 }
 if(m.name==='Wheel_Core'||m.name==='Strap')return
 if(liner||m.name==='Laces'){
  m.bumpScale=.0003
  m.envMapIntensity=.13
  if(!liner)return
 }
 // Pick once per part, never per frame or shader recompilation.
 const offsets=new T.Vector4(random(),random(),random(),random())
 const slope=(random()-.5)*(sole?.15:.85)
 const pattern=new T.Vector4(slope,slope+(random()<.5?-1:1)*(.27+.6*random()),.75+random()*.65,.75+random()*.5)
 m.onBeforeCompile=sh=>{
  sh.uniforms.wearOffsets={value:offsets}
  if(liner){
   sh.uniforms.linerPrint={value:linerPrint}
   sh.uniforms.linerTag={value:linerTag}
  }
  else{
   sh.uniforms.scuffMap={value:getAbrasion()}
   sh.uniforms.wearPattern={value:pattern}
   if(sole)sh.uniforms.framePrint={value:framePrint}
  }
  const varyings='varying vec3 bootP,bootN;\n'
  sh.vertexShader=varyings+sh.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nbootP=position*1000.;bootN=normal;')
  if(liner){
   sh.fragmentShader=varyings+'uniform sampler2D linerPrint,linerTag;uniform vec4 wearOffsets;\n'+sh.fragmentShader
    .replace('#include <color_fragment>',`#include <color_fragment>
     vec3 p=bootP;
     vec2 radial=vec2(p.x+62.,p.y);
     float around=atan(radial.y,radial.x)/6.2831853;
     vec2 knitUV=vec2(around*6.,p.z/43.)+wearOffsets.xy;
     vec3 knit=texture2D(linerPrint,knitUV).rgb;
     // Follow the curved collar, keeping the inside of the boot dark.
     float outer=smoothstep(-.12,.28,dot(bootN.xy,radial/max(1.,length(radial)))+.45*bootN.z);
     float hem=275.-.006*(p.x+52.)*(p.x+52.)+6.*smoothstep(-25.,-8.,p.x);
     float piping=smoothstep(hem-.55,hem+.55,p.z)*smoothstep(-100.,-72.,p.x)*outer;
     float seam=1.-smoothstep(.2,.8,abs(p.z-hem-1.6));
     diffuseColor.rgb=mix(knit,vec3(.84,.855,.86)*(1.-.19*seam),piping);
     vec2 tagUV=vec2(-sign(p.y)*(p.x+38.),p.z-264.+.24*(p.x+38.));
     vec2 tab=abs(tagUV);
     float label=(1.-smoothstep(7.,7.6,tab.x))*(1.-smoothstep(3.9,4.5,tab.y))*outer;
     diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(linerTag,.5+tagUV/vec2(16.,9.)).rgb,label);
    `)
   return
  }
  sh.fragmentShader=varyings+'uniform sampler2D scuffMap,framePrint;uniform vec4 wearOffsets,wearPattern;\n'+sh.fragmentShader
   .replace('#include <color_fragment>',`#include <color_fragment>
    vec3 p=bootP;
    float ax=abs(p.x),ay=abs(p.y);
    vec2 planeUV=p.xz+vec2(.32,.14)*p.y;
    float contactWear=0.;
    ${sole?`
     // Longitudinal soul slides and transverse H-block grinds.
     float down=smoothstep(.04,.77,-bootN.z);
     float soleEdge=smoothstep(24.,31.,ay)*(1.-smoothstep(60.5,65.,p.z));
     float soul=soleEdge*(.55+.45*down);
     float arch=24.1-.0096*p.x*p.x+6.9*smoothstep(16.,21.7,ay);
     float groove=(1.-smoothstep(30.,38.,ax))*(1.-smoothstep(25.,28.,ay))
                  *(1.-smoothstep(.15,3.8,p.z-arch));
     float load=.73+.18*sin(.049*p.x+wearOffsets.x*6.)+.09*cos(.16*p.x+.1*p.y);
     contactWear=max(soul*load,groove*(.57+.43*down));
     vec2 across=vec2(p.y,p.x+.32*p.z);
     vec2 lipUV=vec2(p.x,p.z-arch);
     planeUV=p.z<43.?mix(across,lipUV,smoothstep(18.5,21.5,ay))
                     :vec2(p.x,p.y+sign(p.y)*.65*(p.z-60.));
     diffuseColor.rgb*=1.-.24*smoothstep(42.,60.,p.z)*(1.-smoothstep(22.,30.,ay));
     vec2 printUV=vec2(.5-sign(p.y)*(p.x+62.)/43.,.5+(p.z-77.)/13.);
     float ink=texture2D(framePrint,printUV).a;
     if(ay>48.&&max(abs(printUV.x-.5),abs(printUV.y-.5))<.5)
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.009,.023),ink);
    `:cuff?`
     // The top lip and the ridge just below the buckle protrude first.
     float q=(p.x+81.)/35.;
     float rim=236.+22.*exp(-q*q);
     float outward=smoothstep(.05,.7,sign(p.y)*bootN.y+.65*bootN.z);
     float crown=(1.-smoothstep(1.,10.,rim-p.z))*smoothstep(33.,47.,ay);
     float lip=1.-smoothstep(2.,11.,abs(p.z-211.+.22*(p.x+65.)));
     float ridge=lip*smoothstep(49.,60.,ay);
     float pivot=length(p.xz-vec2(-104.75,144.85));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.039,.039,.043),1.-smoothstep(8.7,9.3,pivot));
     float patchX=p.x+99.-48.*wearOffsets.w;
     float hit=exp(-patchX*patchX/(200.+190.*wearOffsets.y));
     float upperX=p.x+100.-40.*wearOffsets.x;
     float upperHit=exp(-upperX*upperX/(110.+160.*wearOffsets.z));
     contactWear=outward*max(crown*(.14+.92*upperHit),ridge*(.13+.84*hit));
    `:wheel?`
     contactWear=1.-smoothstep(6.,13.,ay);
     planeUV=vec2(atan(p.z,p.x)*29.,p.y);
    `:`
     // The rims of the eyelets are part of the shell in this mesh.
     float eye=min(length(p.xz-vec2(-47.7,169.3)),length(p.xz-vec2(-17.4,150.3)));
     eye=min(eye,min(length(p.xz-vec2(15.,136.2)),length(p.xz-vec2(46.4,126.6))));
     eye=min(eye,length(p.xz-vec2(79.6,121.8)));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.023,.024,.029),1.-smoothstep(5.5,6.1,eye));
     vec2 delta=vec2(p.x-22.-47.*wearOffsets.z,p.z-107.+.39*(p.x-44.))/vec2(19.,3.8);
     contactWear=.63*exp(-dot(delta,delta))*smoothstep(33.,49.,ay);
    `}
    vec2 longUV=vec2(planeUV.x,planeUV.y+planeUV.x*wearPattern.x)*vec2(.0029,.014)*wearPattern.z;
    vec2 shortUV=vec2(planeUV.x,planeUV.y+planeUV.x*wearPattern.y)*vec2(.0067,.022);
    float streak=texture2D(scuffMap,longUV+wearOffsets.xy).r;
    float nick=texture2D(scuffMap,shortUV+wearOffsets.zw).r;
    float grit=texture2D(scuffMap,planeUV.yx*vec2(.009,.019)+wearOffsets.wy).r;
    float score=smoothstep(.515,.72,max(streak,nick*.89)+.32*(grit-.46));
    float wear=clamp(contactWear*wearPattern.w,0.,1.);
    ${wheel?`
     diffuseColor.rgb+=vec3(.057,.053,.049)*wear*(.39+.72*score+.48*grit);
    `:`
     // Fine ingrained dust on the lower moulding and the toe.
     float lower=1.-smoothstep(48.,137.,p.z);
     float toeRub=smoothstep(99.,154.,p.x)*smoothstep(.2,.8,abs(bootN.y));
     float grime=clamp(.24*lower+.35*toeRub,0.,1.)*(.25+.75*grit);
     diffuseColor.rgb*=1.-grime*vec3(.46,.51,.58);
     float rubbed=smoothstep(.39,.57,streak+.38*(grit-.46));
     float transfer=wear*clamp(${sole?'.18+.29*rubbed':'.025+.21*rubbed'}+.76*score,0.,1.);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.096,.081,.066),transfer);
    `}
   `)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor+wear*(.29*score-.12+.21*(grit-.45)),.19,.95);
   `)
 }
 m.customProgramCacheKey=()=>'dallas-'+m.name
}
const kit={
 Shell:[0xe2dfd8,.45],Cuff:[0xd8d9d4,.41],Liner:[0xffffff,.91],
 Frame:[0xd6d4ce,.48],Strap:[0x1b1b20,.48],Wheel_Core:[0x141519,.35],
 Wheel_Urethane:[0x292a2e,.51],Laces:[0x1c1e26,.86],Metal:[0x454345,.39]
}
// Brightest texel of Qwantani Sunset (2k). Rotate the photograph and the
// specular environment together so highlights and shadows point at the same sun.
const sunAzimuth=.065,sunDir=new T.Vector3(cos(sunAzimuth),.216,sin(sunAzimuth)).normalize()
const skyLon=2*PI*(1228.5/2048-.5),skyLat=PI*(.5-477.5/1024)
const capturedSun=new T.Vector3(cos(skyLon)*cos(skyLat),sin(skyLat),sin(skyLon)*cos(skyLat))
const skyRotation=new T.Quaternion().setFromUnitVectors(capturedSun,sunDir)
const skyLookup=new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(skyRotation)).transpose()
// The directional light supplies the direct solar radiance. Keep the sky and
// cloud contrast in the reflection map without counting the sun twice.
const rgb=sky.image.data,limit=T.DataUtils.toHalfFloat(18)
for(let i=0;i<rgb.length;i+=4){
 const peak=max(rgb[i],rgb[i+1],rgb[i+2])
 if(peak<=limit)continue
 const scale=18/T.DataUtils.fromHalfFloat(peak)
 for(let j=i;j<i+3;j++)rgb[j]=T.DataUtils.toHalfFloat(T.DataUtils.fromHalfFloat(rgb[j])*scale)
}
scene.environment=sky
scene.environmentIntensity=.18
scene.environmentRotation.setFromQuaternion(skyRotation)
// loadSkates shares materials across both feet. Give each side and wheel its
// own uniforms, reusing the matching material in the two comparison views.
// Timed screenshots stay reproducible. Live sessions get a fresh pair.
{
 let state=params.has('t')?31571:1+Math.floor(Math.random()*2147483646)
 const random=()=>(state=state*16807%2147483647)/2147483647
 for(const side of [0,1]){
  const finishes=new Map()
  for(const foot of [feetA[side],feetB[side]]){
   let wheel=0
   function finish(source){
    if(!Object.hasOwn(kit,source.name))return source
    const key=source.name==='Wheel_Urethane'?'tread'+wheel++:source.name
    if(finishes.has(key))return finishes.get(key)
    const m=source.clone(),[color,roughness]=kit[source.name]
    m.color.setHex(color)
    m.roughness=roughness
    m.envMap=sky
    m.envMapRotation.copy(scene.environmentRotation)
    m.envMapIntensity=.21
    skateFinish(m,random)
    shadeRecesses(m)
    finishes.set(key,m)
    return m
   }
   foot.traverse(mesh=>{
    if(mesh.isMesh)mesh.material=Array.isArray(mesh.material)?mesh.material.map(finish):finish(mesh.material)
   })
  }
 }
}
const windTime={value:0}
const HAZE=`
 const vec3 sunset=vec3(${sunDir.toArray().join(',')});
 vec3 hazeColor(vec3 d){
  float s=max(0.,dot(normalize(d.xz+1e-5),normalize(sunset.xz)));
  return mix(vec3(.38,.435,.50),vec3(.69,.425,.277),pow(s,5.))
    +vec3(.36,.19,.065)*pow(s,36.);
 }`
scene.fog=new T.FogExp2(0xc78c85,.0027)
T.ShaderChunk.fog_pars_vertex='#ifdef USE_FOG\n varying float vFogDepth;varying vec3 vFogRay;\n#endif'
T.ShaderChunk.fog_vertex='#ifdef USE_FOG\n vFogDepth=-mvPosition.z;vFogRay=mvPosition.xyz*mat3(viewMatrix);\n#endif'
T.ShaderChunk.fog_pars_fragment='#ifdef USE_FOG\n uniform vec3 fogColor;uniform float fogDensity;varying float vFogDepth;varying vec3 vFogRay;'+HAZE+'\n#endif'
// thinner with height (tower tops stay clearer than the ground haze), never fully opaque
T.ShaderChunk.fog_fragment=`#ifdef USE_FOG
 float fogFactor=1.-exp(-fogDensity*max(length(vFogRay)-6.,0.));
 fogFactor*=.8-.45*smoothstep(5.,85.,cameraPosition.y+vFogRay.y);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeColor(vFogRay),fogFactor);
#endif`
{
 const dome=new T.Mesh(new T.SphereGeometry(1,48,24),new T.ShaderMaterial({
  uniforms:{map:{value:sky},skyLookup:{value:skyLookup},cloudTime:windTime},
  vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;}',
  fragmentShader:`
   uniform sampler2D map;uniform mat3 skyLookup;uniform float cloudTime;varying vec3 dir;
   #include <common>
   ${HAZE}
   void main(){
    vec3 d=normalize(dir);
    // Advect the upper sky, leaving the horizon and solar disc fixed.
    float drift=smoothstep(.12,.48,d.y)*smoothstep(.06,.32,length(d-sunset));
    vec3 cloud=normalize(d+drift*vec3(.034*sin(cloudTime*.014),0.,.062*sin(cloudTime*.017)));
    vec3 radiance=texture2D(map,equirectUv(skyLookup*cloud)).rgb;
    float angle=length(d-sunset);
    float disc=1.-smoothstep(.005,.0075,angle);
    vec3 col=mix(hazeColor(d),radiance*mix(vec3(.24,.205,.186),vec3(.118,.15,.19),smoothstep(.06,.32,d.y)),smoothstep(-.015,.12,d.y));
    col+=vec3(1.,.72,.38)*(.00024/(.00017+angle*angle)+disc*12.);
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  side:T.BackSide,depthWrite:false,fog:false
 }))
 dome.frustumCulled=false
 dome.renderOrder=-1
 scene.add(dome)
}
repeat(facadeMap,true);repeat(facadeNormal)
facadeMap.repeat.set(.33,.33);facadeNormal.repeat.copy(facadeMap.repeat)

// Raking light from the valley puts an amber rim on the dark skate shells.
const sun=new T.DirectionalLight(0xffc798,3.8)
sun.position.copy(sunDir).multiplyScalar(40).add(new T.Vector3(6,2,0))
sun.target.position.set(6,2,0)
sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-24,right:24,top:22,bottom:-22,near:1,far:90})
sun.shadow.mapSize.setScalar(min(renderer.capabilities.maxTextureSize,qualityLevel.shadow))
sun.shadow.bias=-.0002
sun.shadow.normalBias=.012
sun.shadow.radius=2.1
scene.add(sun,sun.target,new T.HemisphereLight(0xc2dcff,0xd4ae90,.81))
// Isolate the moving skates from the static park. Layer 3 is visible to
// both player cameras and only the narrow shadow camera, never the park map.
const skateMapSize=qualityLevel.detail||(qualityLevel.samples?1024:0)
const detail=new T.DirectionalLight(0xffc798,0)
function followShadow(x,y,z){
 // No snapping here. Only the skates cast into this map, so its origin
 // must translate continuously with them, even for sub-texel motion.
 const centre=detail.target.position.set(x,y,z)
 detail.position.copy(centre).addScaledVector(sunDir,6)
}
function isolateSkates(feet){
 for(const foot of feet)foot.traverse(mesh=>{
  if(mesh.isMesh&&mesh.castShadow)mesh.layers.set(3)
 })
}
if(skateMapSize){
 camA.layers.enable(3);camB.layers.enable(3)
 sun.shadow.camera.layers.enable(2)
 detail.castShadow=true
 detail.shadow.camera.layers.set(3)
 Object.assign(detail.shadow.camera,{left:-1.6,right:1.6,top:1.6,bottom:-1.6,near:.1,far:16})
 detail.shadow.mapSize.setScalar(skateMapSize)
 detail.shadow.bias=-.00008
 detail.shadow.normalBias=.002
 detail.shadow.radius=1.2
 scene.add(detail,detail.target)
 // Both maps describe the same sun. Combine their visibility before the
 // BRDF, with no second light contribution or duplicate skate silhouette.
 const lights=T.ShaderChunk.lights_fragment_begin
 const dirShadow=lights.split('\n').find(line=>line.includes('getShadow( directionalShadowMap[ i ]'))
 if(!dirShadow)throw Error('Three.js directional lighting changed')
 T.ShaderChunk.lights_fragment_begin=lights.replace(dirShadow,line=>`
  #if UNROLLED_LOOP_INDEX == 0
   ${line}
   #if NUM_DIR_LIGHT_SHADOWS == 2
    directionalLightShadow=directionalLightShadows[1];
    ${line.replaceAll('[ i ]','[ 1 ]')}
   #endif
  #endif
 `)
}

// ---------------------------------------------------------------- materials
function canvasTexture(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h
 paint(c.getContext('2d'),w,h)
 return repeat(new T.CanvasTexture(c),true)
}
let seed=-1222723705 // independent starting point for the painted strips and tufts
const rand=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
const paintMap=canvasTexture(512,512,(g,w,h)=>{
 g.fillStyle='#c89121';g.fillRect(0,0,w,h)
 for(let i=0;i<9600;i++){g.fillStyle=rand()<.7?'#9c968c':'#c8bfa9';g.globalAlpha=.5+rand()*.5;g.fillRect(rand()*w,rand()*h,1+rand()**3*12,1+rand()*6)}
})
const concrete=new T.MeshStandardMaterial({...cement,normalScale:new T.Vector2(.76,.76),color:0xe6e7ea,roughness:1})
const walk=new T.MeshStandardMaterial({...cement,normalScale:new T.Vector2(.62,.62),color:0xfffefa,roughness:1})
const grass=new T.MeshLambertMaterial({...turf,normalScale:new T.Vector2(.28,.28)})
const asphalt=new T.MeshStandardMaterial({...road,normalScale:new T.Vector2(.66,.66),color:0xcecdd2,roughness:1})
// Lawn look, shared by the ground and the grass tufts: world-space colour patches
// (lush / mown / dry) so both always match, plus a light wind sway on the tufts.

// Bake broad, soft tree and planting shadows onto the lawn once. The same
// world-space mask darkens the instanced grass outside the shadow camera too.
const shadeMap=canvasTexture(1024,1024,(ctx,w,h)=>{
 ctx.fillStyle='white';ctx.fillRect(0,0,w,h)
})
shadeMap.colorSpace=T.NoColorSpace
shadeMap.wrapS=shadeMap.wrapT=T.ClampToEdgeWrapping
const shadeCtx=shadeMap.image.getContext('2d')
function canopyShade(x,z,radius,opacity){
 const u=(x+32)*8,v=(64-z)*8,d=radius*8
 const fade=shadeCtx.createRadialGradient(u,v,0,u,v,d)
 fade.addColorStop(0,'rgba(0,0,0,'+opacity+')');fade.addColorStop(1,'rgba(0,0,0,0)')
 shadeCtx.fillStyle=fade;shadeCtx.fillRect(u-d,v-d,d*2,d*2)
}
// Each plant card has one set of triangles. Keep its assigned crown/ground
// normal on both sides so the lighting doesn't invert as the camera passes.
function plantNormals(shader){
 shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
  #include <normal_fragment_begin>
  normal*=faceDirection;
 `)
}
function grassLook(mat,sway){
 mat.onBeforeCompile=sh=>{
  if(sway)plantNormals(sh)
  sh.uniforms.windTime=windTime
  sh.uniforms.shadeMap={value:shadeMap}
  sh.uniforms.lawnPhoto={value:turf.map}
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWp;uniform float windTime;')
   .replace('#include <begin_vertex>',`#include <begin_vertex>
    vec4 wp4=vec4(transformed,1.);
    #ifdef USE_INSTANCING
     wp4=instanceMatrix*wp4;
    #endif
    vWp=(modelMatrix*wp4).xyz;
    ${sway?`
     float fade=1.-smoothstep(${(qualityLevel.range*.52).toFixed(1)},${qualityLevel.range}.,distance(cameraPosition,vWp));
     transformed.y*=fade;
     transformed.xz+=vec2(sin(windTime*1.6+vWp.x*.7+vWp.z*.5),cos(windTime*1.3+vWp.z*.8))*.03*uv.y*fade;
    `:''}`)
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vWp;
   uniform sampler2D shadeMap,lawnPhoto;
   float gh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}`)
   .replace('#include <map_fragment>',`#include <map_fragment>
    vec2 p=vWp.xz;
    float macro=gn(p*.14)*.55+gn(p*.45)*.28+gn(p*2.7)*.17;
    float dry=smoothstep(.43,.71,macro+.12*(gn(p*.053+7.)-.5));
    float shade=texture2D(shadeMap,(p+vec2(32.,64.))/128.).r;

    // Keep cutouts and soil the same colour at grazing angles. Vary the
    // colour of the blades along their height and in irregular dry patches.
    float straw=smoothstep(.57,.82,macro+.16*(gn(p*1.35)-.5)+.1*(gn(p*7.)-.5));
    vec3 green=mix(vec3(.38,.62,.34),vec3(.76,.71,.43),dry);
    green=mix(green,vec3(.94,.8,.54),straw*.78);
    ${sway?`float tip=smoothstep(.04,.9,vMapUv.y);
    diffuseColor.rgb=texture2D(lawnPhoto,p*.5).rgb*green*mix(.65,1.18,tip)*(vec3(.87)+diffuseColor.rgb*.85);`:`
    vec2 uv2=mat2(.57,.48,-.48,.57)*vMapUv;
    vec3 second=texture2D(map,uv2).rgb;
    diffuseColor.rgb=mix(diffuseColor.rgb,second,.45*smoothstep(.15,.55,macro))*green;`}
    diffuseColor.rgb*=shade*(.69+.56*macro);`)
 }
 mat.customProgramCacheKey=()=>'grass'+sway
}
grassLook(grass,false)
// Hard ground: world-space staining and worn, glossier patches that catch the low sun.
const hardWear=wearField(min(4,aniso))
function surfaceLook(mat,stain,gloss){
 mat.onBeforeCompile=sh=>{
  sh.uniforms.wearField=hardWear
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWp;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;')
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 vWp;
   uniform sampler2D wearField;
   float sh1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float sn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(sh1(i),sh1(i+vec2(1,0)),f.x),mix(sh1(i+vec2(0,1)),sh1(i+vec2(1,1)),f.x),f.y);}`)
   .replace('#include <map_fragment>',`#include <map_fragment>
    vec2 q=vWp.xz+vWp.y*vec2(.21,1.);
    float stainN=sn(q*.35)*.55+sn(q*1.7)*.3+sn(q*6.)*.15;
    // Different scales keep the rubber marks and cracks from repeating together.
    vec3 scars=texture2D(wearField,q*.107+vec2(.17,.26)).rgb;
    vec3 micro=texture2D(wearField,mat2(.18,.12,-.12,.18)*q).rgb;
    float scuff=(scars.g+micro.g*.48)*smoothstep(.18,.65,stainN);
    float split=max(scars.r,micro.r*.68)*smoothstep(.19,.52,stainN);
    float repair=0.;
    diffuseColor.rgb*=1.-min(.82,.66*split+.49*scuff);
    ${mat===walk?`
     // Pale poured concrete in the park, below the street sidewalk.
     diffuseColor.rgb*=mix(vec3(1.95,2.01,2.06),vec3(1.),smoothstep(.0,.4,vWp.y));
    `:''}
    ${mat===asphalt?`
     vec2 local=vWp.xz-vec2(${streetX},${streetZ});
     float across=dot(local,vec2(${sin(streetAngle)},${-cos(streetAngle)}));
     float edge=min(abs(across-2.75),abs(across-11.5));
     float grit=sn(vWp.xz*36.);
     repair=scars.b*smoothstep(.24,.57,stainN);
     diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(map,vMapUv*1.41+.34).rgb*vec3(.31,.32,.34),repair);
     float oil=smoothstep(.72,.87,sn(q*1.45)*.7+sn(q*6.)*.3)*(1.-smoothstep(.0,1.3,edge));
     diffuseColor.rgb*=1.-oil*.44;
     scuff+=oil*.93;
     float sediment=(1.-smoothstep(.0,.11+.46*stainN*grit,edge))*smoothstep(4.,5.,vWp.y);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.18,.13,.08)*(.24+grit),sediment*.52);
     float lane=abs(across-7.12);
     float tracks=1.-smoothstep(.0,.46,abs(abs(lane-2.18)-.83));
     diffuseColor.rgb*=1.-.15*tracks*smoothstep(4.,5.,vWp.y);
    `:''}
    ${mat===concrete?`
     float drip=sn(vWp.xz*vec2(23.,31.)+vWp.y*.34);
     float streak=smoothstep(.58,.92,drip)*(.3+.7*sn(q*2.));
     diffuseColor.rgb*=1.-streak*(1.-abs(normalize(cross(dFdx(vWp),dFdy(vWp))).y))*.6;
    `:''}
    diffuseColor.rgb*=1.+${stain.toFixed(3)}*(stainN-.62);`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor-.29*scuff+.12*split-.13*repair-${gloss.toFixed(3)}*smoothstep(.42,.75,sn(vWp.xz*.22+3.)*.7+sn(vWp.xz*1.3)*.3),.25,1.);`)
 }
 mat.customProgramCacheKey=()=>'surface'+stain+'/'+gloss
}
surfaceLook(asphalt,.68,.19)
surfaceLook(walk,.65,.14)
surfaceLook(concrete,.58,.11)
// Chips expose the same stone underneath the paint as on the adjacent tread.
const paint=new T.MeshStandardMaterial({...cement,normalScale:new T.Vector2(.58,.58),roughness:.9})
paint.onBeforeCompile=sh=>{
 sh.uniforms.enamel={value:paintMap}
 sh.uniforms.wearField=hardWear
 sh.uniforms.abrasion={value:getAbrasion()}
 sh.fragmentShader='uniform sampler2D enamel,wearField,abrasion;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
  #include <map_fragment>
  vec3 enamelRGB=texture2D(enamel,vMapUv*2.5).rgb;
  float pits=texture2D(roughnessMap,vMapUv*1.7).r;
  vec2 wearUV=vMapUv*2.5;
  float fade=texture2D(abrasion,wearUV.yx*vec2(.25,.68)).r;
  float lossArea=texture2D(wearField,wearUV*.21+.4).b;
  float rub=texture2D(wearField,wearUV*.28).g;
  float coverage=smoothstep(.49,.85,pits-.85*enamelRGB.b+.61*(fade-.52)-.32*lossArea-.54*rub);
  enamelRGB*=mix(vec3(.66,.62,.56),vec3(1.05,1.,.86),smoothstep(.27,.58,fade));
  diffuseColor.rgb=mix(diffuseColor.rgb,enamelRGB*(.63+diffuseColor.g*1.7),coverage)*(1.-.31*rub);
 `)
}
const fence=new T.MeshStandardMaterial({color:0x60686e,metalness:.72,roughness:.48})
const railSteel=railFinish()
lightFrom(railSteel,stepLight,1.08)
lightFrom(fence,stepLight,.82)
// Extend railFinish's longitudinal coordinate across consecutive instances.
// The two rails run monotonically along X, with matching local cross sections.
const finishTube=railSteel.onBeforeCompile
// Two sole segments in world space, updated per view for split-screen playback.
const soleEnds={value:Array.from({length:4},()=>new T.Vector3())}
function updateRailContact(feet){
 for(let i=0;i<2;i++){
  const foot=feet[i]
  foot.updateWorldMatrix(true,false)
  soleEnds.value[2*i].set(-.108,.066,0).applyMatrix4(foot.matrixWorld)
  soleEnds.value[2*i+1].set(.108,.066,0).applyMatrix4(foot.matrixWorld)
 }
}
railSteel.onBeforeCompile=shader=>{
 finishTube(shader)
 shader.uniforms.soleEnds=soleEnds
 shader.uniforms.liveReflection=ssrEnabled
 shader.vertexShader='varying vec3 railWorld;\n'+shader.vertexShader.replace('localRail=position;',`
  localRail=position;
  vec4 railPoint=vec4(position,1.);
  #ifdef USE_INSTANCING
   railPoint=instanceMatrix*railPoint;
   localRail.y=railPoint.x;
  #endif
  railWorld=(modelMatrix*railPoint).xyz;
 `)
 shader.fragmentShader=`
  varying vec3 railWorld;
  uniform vec3 soleEnds[4];
  uniform bool liveReflection;
  float soleDistance(vec3 a,vec3 b){
   vec3 axis=b-a, p=railWorld-a;
   return length(p-axis*clamp(dot(p,axis)/max(dot(axis,axis),.00001),0.,1.));
  }
  // Closest approach of a reflected ray to the moving shell centreline.
  float shellReflection(vec3 ray,vec3 a,vec3 b,float blur){
   vec3 axis=b-a,p=a-railWorld+vec3(0.,.062,0.);
   vec3 side=axis-ray*dot(axis,ray);
   float t=clamp(-dot(side,p)/max(.00001,dot(side,side)),0.,1.);
   vec3 delta=p+t*axis;
   float d=dot(delta,ray);
   float edge=.008+abs(d)*blur*blur;
   return smoothstep(.015,.07,d)*(1.-smoothstep(.38,1.12,d))*
    (1.-smoothstep(.05-edge,.05+edge,length(delta-d*ray)));
  }
 `+shader.fragmentShader.replace('#include <aomap_fragment>',`
  #include <aomap_fragment>
  float gap=min(soleDistance(soleEnds[0],soleEnds[1]),soleDistance(soleEnds[2],soleEnds[3]));
  float contact=1.-smoothstep(.028,.115,gap);
  ${qualityLevel.samples?`
  if(!liveReflection&&gap<1.22){
   vec3 ray=reflect(normalize(railWorld-cameraPosition),normalize(normal*mat3(viewMatrix)));
   float boot=max(shellReflection(ray,soleEnds[0],soleEnds[1],roughnessFactor),
                  shellReflection(ray,soleEnds[2],soleEnds[3],roughnessFactor));
   reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,
     vec3(.34,.32,.29)*diffuseColor.rgb,boot*.78*(1.-roughnessFactor));
  }`:''}
  reflectedLight.indirectDiffuse*=1.-.64*contact;
  reflectedLight.indirectSpecular*=1.-.78*contact;
  reflectedLight.directSpecular*=1.-.5*contact;
 `)
}

// Small merge (the trimmed three package has no BufferGeometryUtils): position, normal, uv.
function mergeGeometries(list){
 const parts=list.map(g=>g.index?g.toNonIndexed():g),out=new T.BufferGeometry()
 for(const [name,size] of [['position',3],['normal',3],['uv',2]]){
  const total=parts.reduce((n,g)=>n+g.attributes[name].count,0),data=new Float32Array(total*size)
  let o=0
  for(const g of parts){data.set(g.attributes[name].array,o);o+=g.attributes[name].array.length}
  out.setAttribute(name,new T.BufferAttribute(data,size))
 }
 return out
}
const add=(geo,mat,shadow=true)=>{const m=new T.Mesh(geo,mat);m.castShadow=m.receiveShadow=shadow;scene.add(m);return m}

// World-space UVs (metres) for axis-aligned boxes after they are moved in place.
function worldUV(geo){
 const p=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv
 for(let i=0;i<p.count;i++){
  const ax=abs(n.getX(i)),ay=abs(n.getY(i))
  const [u,v]=ay>.5?[p.getX(i),p.getZ(i)]:ax>.5?[p.getZ(i),p.getY(i)]:[p.getX(i),p.getY(i)]
  uv.setXY(i,u,v)
 }
 return geo
}
function boxGeo(x0,x1,y0,y1,z0,z1){
 const g=new T.BoxGeometry(x1-x0,y1-y0,z1-z0)
 g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)
 return worldUV(g)
}

function streetDetails({roadPoint,roadBox,H,mergeGeometries,add}){
 const frame=[],slots=[],line=[]
 for(const a of [-32.2,-11.3,6.1,28.5])for(const b of [2.78,11.12]){
  frame.push(roadBox(b,b+.34,H-.005,H-.002,a,a+.69))
  for(let j=0;j<12;j++){
   const x=a+.034+j*.053
   for(const offset of [.028,.181])slots.push(roadBox(b+offset,b+offset+.13,H-.002,H-.001,x,x+.031))
  }
 }
 const iron=new T.MeshStandardMaterial({color:0x544e47,roughness:.65,metalness:.71})
 add(mergeGeometries(frame),iron,false).receiveShadow=true
 add(mergeGeometries(slots),new T.MeshStandardMaterial({color:0x161412}),false).receiveShadow=true
 // Service lines terminate on the far-side lamp poles. Keep clear of the skating line.
 for(let a=-40.5;a<31.5;a+=18){
  const pt=(s,y)=>{const [x,z]=roadPoint(a+s,12.2);return new T.Vector3(x,H+y,z)}
  for(const height of [5.82,6.08]){
   const curve=new T.QuadraticBezierCurve3(pt(0,height),pt(9,height-.98),pt(18,height))
   line.push(new T.TubeGeometry(curve,18,.014,5,false))
  }
  for(const s of a===13.5?[0,18]:[0])line.push(new T.CylinderGeometry(.094,.094,.36,10).translate(...pt(s,5.95).toArray()))
 }
 add(mergeGeometries(line),new T.MeshStandardMaterial({color:0x292a2b,roughness:.77}),false)
}

// ---------------------------------------------------------------- the spot
// Samples along s, always including the kinks so the profile stays exact.
function sList(a,b,step=.1){
 const n=max(1,Math.ceil((b-a)/step)),out=[]
 for(let i=0;i<=n;i++)out.push(a+(b-a)*i/n)
 for(const k of kinks)if(k>a&&k<b)out.push(k)
 return [...new Set(out)].sort((p,q)=>p-q)
}
// Solid that follows the plan curve: s∈[a,b], n∈[n0,n1], top(s)/bottom(s) heights.
// Flat-shaded triangles; each face is wound to point away from the solid.
function band(a,b,n0,n1,top,bot,step=.1,out={pos:[],uv:[]}){
 const S=sList(a,b,step)
 const P=(s,n,y)=>{
  const [x,z]=toWorld(s,n),v=new T.Vector3(x,y,z)
  v.run=s;v.offset=n
  return v
 }
 const e1=new T.Vector3(),e2=new T.Vector3()
 function quad(p,q,r,t,dir,uvs){
  e1.subVectors(q,p);e2.subVectors(r,p)
  const flip=e1.cross(e2).dot(dir)<0
  const tri=flip?[p,r,q,p,t,r]:[p,q,r,p,r,t],tuv=flip?[0,2,1,0,3,2]:[0,1,2,0,2,3]
  for(const v of tri){
   out.pos.push(v.x,v.y,v.z)
   if(out.corners){
    // On the horizontal tread measure distance from the riser. On its
    // front face measure height above the following tread.
    const corner=dir.y>0?v.run-a:dir.y===0&&v.run===b?v.y-top(b)+RISE:2
    out.corners.push(v.offset,corner)
   }
  }
  for(const i of tuv)out.uv.push(...uvs[i])
 }
 const dirAt=s=>{const f=phi(s);return [new T.Vector3(cos(f),0,sin(f)),new T.Vector3(-sin(f),0,cos(f))]}
 for(let i=0;i<S.length-1;i++){
  const s=S[i],u=S[i+1],[,N]=dirAt((s+u)/2)
  const t00=P(s,n0,top(s)),t01=P(s,n1,top(s)),t10=P(u,n0,top(u)),t11=P(u,n1,top(u))
  const b00=P(s,n0,bot(s)),b01=P(s,n1,bot(s)),b10=P(u,n0,bot(u)),b11=P(u,n1,bot(u))
  quad(t00,t10,t11,t01,new T.Vector3(0,1,0),[[t00.x,t00.z],[t10.x,t10.z],[t11.x,t11.z],[t01.x,t01.z]])
  quad(b00,b10,t10,t00,N.clone().negate(),[[s,bot(s)],[u,bot(u)],[u,top(u)],[s,top(s)]])
  quad(b01,b11,t11,t01,N,[[s,bot(s)],[u,bot(u)],[u,top(u)],[s,top(s)]])
 }
 for(const [s,sign] of [[a,-1],[b,1]]){
  const [D]=dirAt(s)
  const p=P(s,n0,bot(s)),q=P(s,n1,bot(s)),r=P(s,n1,top(s)),t=P(s,n0,top(s))
  quad(p,q,r,t,D.multiplyScalar(sign),[[n0,bot(s)],[n1,bot(s)],[n1,top(s)],[n0,top(s)]])
 }
 return out
}
// One-bounce approximation for the concave step and wall joints. Affect
// indirect light only, leaving the directional shadow test intact.
function stairLight(base){
 const mat=lightFrom(base.clone(),stepLight,.82)
 mat.customProgramCacheKey=()=>base===paint?'stair-paint':'stair-cement'
 mat.onBeforeCompile=sh=>{
  base.onBeforeCompile(sh)
  sh.vertexShader='attribute vec2 corner; varying vec2 stairEdge;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   stairEdge=corner;
  `)
  sh.fragmentShader='varying vec2 stairEdge;\n'+sh.fragmentShader.replace('#include <aomap_fragment>',`
   #include <aomap_fragment>
   float toWall=max(0.,${STAIR_HALF}-abs(stairEdge.x));
   float toStep=max(0.,stairEdge.y);
   float ambient=(1.-.56*exp(-toWall*7.))*(1.-.52*exp(-toStep*18.));
   reflectedLight.indirectDiffuse*=ambient;
   reflectedLight.indirectSpecular*=ambient;
   reflectedLight.indirectDiffuse+=ambient*diffuseColor.rgb*
    (vec3(.084,.048,.017)*exp(-toStep*5.)+vec3(.046,.032,.02)*exp(-toWall*3.));
  `)
 }
 return mat
}
function bandMesh(data,mat,shadow=true){
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(data.pos,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2))
 if(data.corners)g.setAttribute('corner',new T.Float32BufferAttribute(data.corners,2))
 g.computeVertexNormals()
 return add(g,mat,shadow)
}
// Formed concrete cheek walls. UV.x follows the bend; UV.y unwraps the
// chamfer and the two vertical faces around the 35 cm cap.
function retainingWalls(postLocations){
 const positions=[],coords=[],shade=[]
 const width=WALL_OUT-WALL_IN
 const samples=sList(-1.1,RE+.1,.078)
 const crossSection=(s,side)=>{
  const height=line(s)+WALL
  const gap=Math.min(...postLocations.map(t=>abs(s-t)))
  const ring=.34*Math.exp(-gap*gap/.014)
  function vertex(n,drop,v,ao){
   const [x,z]=toWorld(s,n)
   return [x,height-drop,z,s+side*2.7,v,ao]
  }
  const lo=side===1?WALL_IN:-WALL_OUT,hi=lo+width
  const bevel=.013+.003*sin(s*23+side)+.002*cos(s*35)
  return [vertex(lo,2,-2,.54),vertex(lo,.078,-.084,.91),
   vertex(lo,bevel,-.006,.95),vertex(lo+bevel,0,.013,1.08),
   vertex(lo+width/2,0,width/2,1-ring),
   vertex(hi-bevel,0,width-.013,1.08),vertex(hi,bevel,width+.006,.95),
   vertex(hi,.078,width+.084,.91),vertex(hi,2,width+2,.54)]
 }
 function push([x,y,z,u,v,a]){
  positions.push(x,y,z);coords.push(u,v);shade.push(a,a,a)
 }
 for(const side of [-1,1]){
  const sections=samples.map(s=>crossSection(s,side))
  for(let i=1;i<sections.length;i++){
   const a=sections[i-1],b=sections[i]
   for(let j=0;j<a.length-1;j++){
    for(const v of [a[j],a[j+1],b[j],b[j],a[j+1],b[j+1]])push(v)
   }
  }
  for(const end of [0,sections.length-1]){
   const section=sections[end]
   for(let j=1;j<section.length-1;j++){
    const face=[section[0],section[j],section[j+1]]
    if(!end)face.reverse()
    for(const [x,y,z,u,v,a] of face)push([x,y,z,z+.43*x,y,a])
   }
  }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
 geo.setAttribute('color',new T.Float32BufferAttribute(shade,3))
 geo.computeVertexNormals()
 const cap=new T.MeshStandardMaterial({...cement,vertexColors:true,normalScale:new T.Vector2(.83,.83),roughness:.96})
 lightFrom(cap,stepLight,1.14)
 cap.onBeforeCompile=sh=>{
  sh.uniforms.wearField=hardWear
  sh.uniforms.abrasion={value:getAbrasion()}
  sh.fragmentShader='uniform sampler2D wearField,abrasion;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec2 st=vMapUv*2.5;
   float dist=min(st.y,.35-st.y);
   float runoff=max(0.,-dist);
   float grit=texture2D(roughnessMap,vMapUv*3.1).r;
   float drip=texture2D(abrasion,vec2(st.y*.17,st.x*.86)).r;
   float crack=texture2D(wearField,st*.29+.16).r;
   float scratch=texture2D(abrasion,st*vec2(.55,4.4)).r;
   float joint=abs(fract(st.x/2.08+.31)-.5)*2.08;
   float groove=1.-smoothstep(.004,.008+fwidth(joint),joint);
   float rim=1.-smoothstep(.006,.036+.023*scratch,abs(dist));
   float polish=rim*smoothstep(.22,.62,scratch)*grit;
   float stains=smoothstep(.54,.77,drip+.11*(grit-.8))*smoothstep(.0,.06,runoff);
   stains*=.45+.55*texture2D(abrasion,st*vec2(.12,.32)).r;
   diffuseColor.rgb*=vec3(.86,.82,.76)*(1.-.56*groove)*(1.-.39*crack)*(1.-.23*stains);
   diffuseColor.rgb*=1.-.15*smoothstep(.15,.53,runoff);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.155,.139,.108)*(.45+scratch),polish*.72);
  `).replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   roughnessFactor=clamp(roughnessFactor-.51*polish+.14*groove,.26,1.);
  `)
 }
 add(geo,cap)
}

// Box in the straight frame of the street on top (local x = s, local z = n).
function topBox(s0,s1,y0,y1,n0,n1){
 const g=new T.BoxGeometry(s1-s0,y1-y0,n1-n0)
 g.translate((s0+s1)/2-ARC0,(y0+y1)/2,(n0+n1)/2)
 g.rotateY(-TURN)
 const [x,z]=centre(ARC0)
 g.translate(x,0,z)
 return worldUV(g)
}
{
 // treads (each one follows the curve) and the worn yellow nosing paint
 const steps={pos:[],uv:[],corners:[]},strips={pos:[],uv:[]}
 const tread=(s0,s1,y)=>band(s0,s1,-STAIR_HALF,STAIR_HALF,()=>y,()=>y-1.4,.12,steps)
 for(let k=0;k<NA-1;k++)tread(k*RUN,(k+1)*RUN,H-RISE*(k+1))
 tread((NA-1)*RUN,B0,YL)
 for(let k=0;k<NB-1;k++)tread(B0+k*RUN,B0+(k+1)*RUN,YL-RISE*(k+1))
 const nose=s=>{
  const y=stairY(s-.01)
  // broad yellow band on every nosing, as in the reference photo
  band(s-.13,s+.003,-STAIR_HALF+.03,STAIR_HALF-.03,()=>y+.004,()=>y,.2,strips)
  band(s,s+.004,-STAIR_HALF+.03,STAIR_HALF-.03,()=>y+.004,()=>y-.09,.2,strips)
 }
 for(let k=0;k<NA;k++)nose(k*RUN)
 for(let k=0;k<NB;k++)nose(B0+k*RUN)
 bandMesh(steps,stairLight(concrete))
 bandMesh(strips,paint,false).receiveShadow=true
 // Fence: 33 mm top tube (same radius as the MACBA rail, so the contact fit carries over),
 // four lower bars (as in the reference photo), posts. The top tube is short cylinders so railFinish keeps its crown on top.
 const up=new T.Vector3(0,1,0),X=new T.Vector3(),Y=new T.Vector3(),Z=new T.Vector3(),basis=new T.Matrix4()
 function orient(mesh,a,b){
  Y.subVectors(a,b).normalize()
  X.copy(up).addScaledVector(Y,-up.dot(Y)).normalize()
  Z.crossVectors(X,Y)
  mesh.quaternion.setFromRotationMatrix(basis.makeBasis(X,Y,Z))
  mesh.position.addVectors(a,b).multiplyScalar(.5)
 }
 const posts=[]
 for(let i=0;i<kinks.length-1;i++){
  const a=kinks[i],b=kinks[i+1],n=Math.max(1,Math.ceil((b-a)/1.8))
  for(let j=0;j<n;j++)posts.push(a+(b-a)*j/n)
 }
 posts.push(RE)
 retainingWalls(posts)
 const ss=sList(RS,RE,.25)
 // Keep local cylinder coordinates for the wear shader. Instance transforms
 // stretch only the axis, so all segments retain the same 33 mm radius.
 const tube=new T.InstancedMesh(new T.CylinderGeometry(.033,.033,.25,36),railSteel,(ss.length-1)*rails.length)
 const segment=new T.Object3D()
 let tubeIndex=0
 tube.castShadow=tube.receiveShadow=true
 scene.add(tube)
 for(const rail of rails){
  const at=(s,dy)=>{const [x,z]=railPoint(rail,s);return new T.Vector3(x,railTop(s)+dy,z)}
  const pts=ss.map(s=>at(s,-.033))
  for(let i=0;i<pts.length-1;i++){
   const a=pts[i],b=pts[i+1]
   orient(segment,a,b)
   segment.scale.y=(a.distanceTo(b)+.002)/.25
   segment.updateMatrix()
   tube.setMatrixAt(tubeIndex++,segment.matrix)
  }
  for(const k of kinks.slice(1,-1))add(new T.SphereGeometry(.033,24,12),railSteel).position.copy(at(k,-.033))
  for(const drop of [.14,.28,.42,.56]){
   const path=new T.CurvePath()
   const bp=ss.map(s=>at(s,-.033-drop))
   for(let i=0;i<bp.length-1;i++)path.add(new T.LineCurve3(bp[i],bp[i+1]))
   add(new T.TubeGeometry(path,bp.length*2,.016,8,false),fence)
  }
  for(const [s,dir] of [[RS,-1],[RE,1]]){
   const cap=add(new T.CylinderGeometry(.034,.034,.012,24),fence)
   const a=at(s,-.033),b=at(s+dir*.05,-.033),tan=b.sub(a).normalize()
   cap.quaternion.setFromUnitVectors(up,tan)
   cap.position.copy(a).addScaledVector(tan,.006)
  }
  for(const s of posts){
   const h=RAIL-WALL-.03,[x,z]=railPoint(rail,s)
   add(new T.CylinderGeometry(.021,.021,h,12),fence).position.set(x,line(s)+WALL+h/2,z)
   // Feet sit flush with the sloping coping. Anchor bolts and washers are
   // baked into the static fence batch together with the mounting plate.
   const tilt=atan(railSlope(s+.001)/railStretch(rail,s))
   const pose=new T.Quaternion().setFromEuler(new T.Euler(0,-phi(s),tilt,'YXZ'))
   const mount=(geo,u,v,w)=>{
    const mesh=add(geo,fence)
    mesh.quaternion.copy(pose)
    mesh.position.set(u,v,w).applyQuaternion(pose).add(new T.Vector3(x,line(s)+WALL,z))
   }
   mount(new T.TorusGeometry(.025,.003,6,18).rotateX(PI/2),0,.032,0)
   mount(new T.BoxGeometry(.128,.012,.128),0,.006,0)
   mount(new T.CylinderGeometry(.023,.036,.023,12),0,.022,0)
   for(const u of [-.045,.045])for(const w of [-.045,.045]){
    mount(new T.CylinderGeometry(.013,.013,.003,10),u,.0135,w)
    mount(new T.CylinderGeometry(.009,.009,.009,6),u,.0195,w)
   }
  }
 }
 // Top: a small pad at the head of the stairs, then the Dallas St sidewalk and road,
 // which run past the stairs at ~60° (satellite: road ≈ 21° N of E, top flight ≈ 39° S of E).
 add(topBox(-2.2,0,H-.5,H+.003,-WALL_OUT,WALL_OUT),walk)
 {
  const ang=streetAngle,e=new T.Vector3(cos(ang),0,sin(ang)),up=new T.Vector3(0,1,0)
  const side=new T.Vector3().crossVectors(e,up)          // right-handed frame: x=e, y=up, z=side
  const [ox,oz]=toWorld(-1.0,0),frame=new T.Matrix4().makeBasis(e,up,side).setPosition(ox,0,oz)
  // "behind" the stairs is -side here
  const back=side.dot(new T.Vector3(-cos(TURN),0,-sin(TURN)))>0?1:-1
  const roadBox=(b0,b1,y0,y1,a0=-45,a1=45)=>{
   const g=new T.BoxGeometry(a1-a0,y1-y0,abs(b1-b0))
   g.translate((a0+a1)/2,(y0+y1)/2,back*(b0+b1)/2)
   g.applyMatrix4(frame)
   return worldUV(g)
  }
  roadPoint=(a,b)=>{const v=new T.Vector3(a,0,back*b).applyMatrix4(frame);return [v.x,v.z]}
  streetDetails({roadPoint,roadBox,H,mergeGeometries,add})
  add(roadBox(.03,14.18,-.5,H-.12,0,44.98),new T.MeshStandardMaterial({map:facadeMap,normalMap:facadeNormal,color:0xb1a398}))
  add(roadBox(0,2.6,H-.5,H),walk)
  add(roadBox(2.6,2.75,H-.5,H+.002),concrete)
  add(roadBox(2.75,11.5,H-.5,H-.004),asphalt).receiveShadow=true
  for(const o of [-.09,.09])add(roadBox(7.06+o,7.18+o,H-.004,H-.001),paint,false)
  add(roadBox(11.5,14.2,H-.5,H),walk)
 // Pavement joints, repaired utility covers and amber road studs.
 {
  const seams=[],studs=[],covers=[]
  for(let a=-44;a<45;a+=2.2){
   seams.push(roadBox(.01,2.6,H-.002,H+.001,a,a+.012),roadBox(11.5,14.2,H-.002,H+.001,a,a+.012))
  }
  for(let a=-42;a<44;a+=3.8)studs.push(roadBox(7.071,7.169,H-.003,H+.012,a,a+.1))
  const iron=canvasTexture(512,512,(g,w,h)=>{
   g.fillStyle='#484347';g.fillRect(0,0,w,h)
   g.translate(256,256);g.rotate(.48)
   g.strokeStyle='#22222a'
   for(const radius of [250,234,217,105,95]){
    g.lineWidth=7;g.beginPath();g.arc(0,0,radius,0,2*PI);g.stroke()
   }
   for(let x=-210;x<=210;x+=23)for(let y=-210;y<=210;y+=23){
    if(Math.hypot(x,y)>202||Math.hypot(x,y)<116)continue
    g.fillStyle='#1b1b20';g.fillRect(x-9,y,18,8)
    g.fillStyle='#928878';g.fillRect(x-9,y-2,18,3)
   }
   g.textAlign='center';g.fillStyle='#aa9e8d';g.font='900 29px Arial'
   g.fillText('LA MESA',0,-2);g.fillText('WATER',0,31)
  })
  for(const a of [-33,-8.9,15,34]){
   const [x,z]=roadPoint(a,8.48)
   covers.push(new T.CircleGeometry(.37,40).rotateX(-PI/2).translate(x,H-.002,z))
  }
  add(mergeGeometries(covers),new T.MeshStandardMaterial({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,map:iron,bumpMap:iron,bumpScale:.004,metalness:.58,roughness:.64,color:0xa9a8a6}),false).receiveShadow=true
  add(mergeGeometries(seams),new T.MeshLambertMaterial({color:0x544d46,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),false).receiveShadow=true
  add(mergeGeometries(studs),new T.MeshStandardMaterial({color:0xffae28,emissive:0x743500,roughness:.26}),false).receiveShadow=true
 }
 }
 // One continuous cap avoids overlapping surfaces at the junction.
 {
  const shape=new T.Shape(walkOutline.map(p=>new T.Vector2(p.x,-p.y)))
  const slab=new T.ExtrudeGeometry(shape,{depth:.38,bevelEnabled:false})
  add(worldUV(slab.rotateX(-PI/2).translate(0,-.38,0)),walk)
  const joints=walkJoints.map(([a,b])=>{
   const yaw=Math.atan2(b.y-a.y,b.x-a.x)
   return new T.PlaneGeometry(a.distanceTo(b),.016).rotateX(-PI/2).rotateY(-yaw)
    .translate((a.x+b.x)/2,.001,(a.y+b.y)/2)
  })
  const grout=new T.MeshLambertMaterial({color:0x817b72,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  add(mergeGeometries(joints),grout,false).receiveShadow=true
 }
 // Hill: world grid, dense (12 cm) around the curved stairs so the grass meets the walls cleanly.
 const axis=(lo,hi,d0,d1,fine)=>{
  const out=[]
  for(let v=lo;v<=hi;){out.push(v);v+=v>=d0&&v<=d1?fine:v>=d0-5&&v<=d1+5?.5:1.5}
  return out
 }
 const xsG=axis(-60,90,-4,16,.12),zsG=axis(-80,80,-7.5,4.5,.12)
 const pos=[],uv=[],idx=[]
 for(const x of xsG)for(const z of zsG){pos.push(x,hillY(x,z),z);uv.push(x,z)}
 const nz=zsG.length
 for(let i=0;i<xsG.length-1;i++)for(let j=0;j<nz-1;j++){
  const a=i*nz+j,b=a+nz
  idx.push(a,a+1,b,b,a+1,b+1)
 }
 const hill=new T.BufferGeometry()
 hill.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 hill.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 hill.setIndex(idx)
 hill.computeVertexNormals()
 add(hill,grass).castShadow=false
}

// Wind collects individual leaves at the kerbs and stair returns. The cutouts
// have a slight fold down the midrib and use the same local height as each tread.
{
 let state=1043
 const r=()=>(state=state*16807%2147483647)/2147483647
 const parts=[],tints=[]
 function scatter(x,y,z){
  const u=Math.floor(r()*5),len=.06+.095*r(),yaw=2*PI*r()
  const g=new T.PlaneGeometry(len*.39,len,2,2).rotateX(-PI/2)
  const {position,uv}=g.attributes
  for(let i=0;i<uv.count;i++){
   const a=uv.getX(i),b=uv.getY(i)
   uv.setXY(i,(u*171+6+162*a)/1024,.49+.51*b)
   position.setY(i,len*(.11*abs(a-.5)+.07*(b-.5)**2))
  }
  g.computeVertexNormals()
  parts.push(g.rotateY(yaw).translate(x,y+.002,z))
  const dry=r(),shade=.72+r()*.62
  for(let i=0;i<g.index.count;i++)tints.push((1.1+dry*1.6)*shade,(1.-dry*.72)*shade,.6*shade)
 }
 for(let i=0;i<250;i++){
  const a=(r()-.5)*53,b=r()<.5?2.85+r()**3*1.7:11.4-r()**3*2.35
  const [x,z]=roadPoint(a,b)
  scatter(x,H-.004,z)
 }
 for(let i=0;i<145;i++){
  const s=r()*SB,n=(r()<.5?-1:1)*(1.51-r()**3*.62)
  // Stay clear of the vertical riser and painted strip.
  if(stairY(s-.09)!==stairY(s+.22))continue
  const [x,z]=toWorld(s,n)
  scatter(x,stairY(s),z)
 }
 for(let i=0;i<78;i++){
  const edge=entryJoints[Math.floor(r()*entryJoints.length)]
  const t=.04+r()**3*.4
  const p=edge[0].clone().lerp(edge[1],r()<.5?t:1-t)
  p.x+=(r()-.5)*1.6;p.y+=(r()-.5)*1.6
  if(onPath(p.x,p.y))scatter(p.x,0,p.y)
 }
 const litter=mergeGeometries(parts)
 litter.setAttribute('color',new T.Float32BufferAttribute(tints,3))
 add(litter,new T.MeshLambertMaterial({map:fallenLeaf,alphaMap:fallenMask,vertexColors:true,alphaTest:.47}))
}

// ---------------------------------------------------------------- grass tufts
const tuftMeshes=[]
// Instanced blade cards on the slopes beside the stairs and on the lawn at the bottom.
// Normals point up so a tuft is lit exactly like the ground under it.
{
 const tuftMap=canvasTexture(256,128,(g,w,h)=>{
  g.clearRect(0,0,w,h)
  for(let i=0;i<90;i++){
   const x=10+rand()*(w-20),lean=(rand()-.5)*46,top=h*(.08+rand()*.5),wd=2.2+rand()*3.2
   const grad=g.createLinearGradient(0,h,0,top)
   grad.addColorStop(0,`hsl(${88+rand()*8},44%,${29+rand()*6}%)`)
   grad.addColorStop(1,`hsl(${80+rand()*16},${42+rand()*12}%,${38+rand()*12}%)`)
   g.fillStyle=grad
   g.beginPath();g.moveTo(x-wd,h);g.quadraticCurveTo(x+lean*.3,h*.5,x+lean,top);g.quadraticCurveTo(x+lean*.5,h*.55,x+wd,h);g.fill()
  }
 })
 tuftMap.wrapS=tuftMap.wrapT=T.ClampToEdgeWrapping
 const mat=new T.MeshLambertMaterial({map:tuftMap,alphaTest:.4,side:T.DoubleSide})
 grassLook(mat,true)
 // Two crossed, double-sided cards.
 const pos=[],nor=[],uv=[]
 for(const a of [0,PI/2]){
  const cx=cos(a)*.5,cz=sin(a)*.5,q=[[-cx,0,-cz,0,0],[cx,0,cz,1,0],[cx,1,cz,1,1],[-cx,1,-cz,0,1]]
  for(const i of [0,1,2,0,2,3]){pos.push(q[i][0],q[i][1],q[i][2]);nor.push(0,1,0);uv.push(q[i][3],q[i][4])}
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geo.setAttribute('normal',new T.Float32BufferAttribute(nor,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 let tseed=5
 const tr=()=>(tseed=tseed*16807%2147483647)/2147483647
 const spots=[]
 for(let i=0;i<110000&&spots.length<40000;i++){
  const ps=tr()*(SB+24),pn=(tr()-.5)*34
  // dense near the stairs and paths, thinning out further away
  if(tr()>1.15-abs(pn)/17)continue
  const [x,z]=toWorld(ps,pn),g=surf(x,z)
  if(g.kind!=='grass'||pathDist(x,z)<.12||streetOffset(x,z)>-.1)continue
  // terrain normal, so a tuft is shaded like the slope it stands on
  const e=.4,gx=(surf(x+e,z).y-surf(x-e,z).y)/(2*e),gz=(surf(x,z+e).y-surf(x,z-e).y)/(2*e)
  if(abs(gx)>1||abs(gz)>1)continue     // foot of a wall
  spots.push(x,g.y,z,-gx,1,-gz)
 }
 // one InstancedMesh per 14 m cell, so cells outside the view are culled
 const cells=new Map()
 for(let o=0;o<spots.length;o+=6){
  const key=Math.floor(spots[o]/14)+','+Math.floor(spots[o+2]/14)
  if(!cells.has(key))cells.set(key,[])
  cells.get(key).push(o)
 }
 const m=new T.Matrix4(),q=new T.Quaternion(),tilt=new T.Quaternion(),up=new T.Vector3(0,1,0),nrm=new T.Vector3(),sc=new T.Vector3(),at=new T.Vector3()
 for(const list of cells.values()){
 const tufts=new T.InstancedMesh(geo,mat,list.length)
 for(let i=0;i<list.length;i++){
  const w=.39+tr()*.39,o=list[i]
  tilt.setFromUnitVectors(up,nrm.set(spots[o+3],spots[o+4],spots[o+5]).normalize())
  m.compose(at.set(spots[o],spots[o+1]-.02,spots[o+2]),tilt.multiply(q.setFromAxisAngle(up,tr()*PI)),sc.set(w,.043+tr()**2*.086,w))
  tufts.setMatrixAt(i,m)
 }
 tufts.count=Math.ceil(list.length*qualityLevel.grass)
 tufts.computeBoundingSphere()
 tufts.receiveShadow=true
 scene.add(tufts);tuftMeshes.push(tufts)
 }
}

// ---------------------------------------------------------------- park dressing
const [stoneScan,bushScan,bermudaScan]=await parkAssets
let foliageMesh
{
 const trunks=[],cores=[],blobs=[]
 // The layout seed is independent of the number of strokes used by other textures.
 seed=353973178
 const bark=new T.MeshStandardMaterial({...trunkScan,color:new T.Color(1.35,1.35,1.35),roughness:.92})
 const core=new T.MeshLambertMaterial({color:0x26301f})
 // Assemble a single cutout from the three pinnate sprays of the jacaranda
 // scan. Only the resulting foliage map is sent to the GPU.
 const sheet=document.createElement('canvas')
 sheet.width=sheet.height=1024
 const ctx=sheet.getContext('2d',{willReadFrequently:true})
 ctx.drawImage(leafPhoto.image,0,0)
 const photo=ctx.getImageData(0,0,1024,1024)
 ctx.drawImage(leafMask.image,0,0)
 const alpha=ctx.getImageData(0,0,1024,1024).data
 for(let i=0;i<alpha.length;i+=4)photo.data[i+3]=alpha[i]
 ctx.putImageData(photo,0,0)
 leafPhoto.dispose();leafMask.dispose()
 const leafMap=canvasTexture(1024,1024,(g,w,h)=>{
  for(let i=0;i<11;i++){
   g.save()
   g.translate(w*.5,h*.5)
   g.rotate(i*2.4)
   const len=330+125*sin(13*i+.5)
   // Each crop starts at the stem base and extends along its local x axis.
   if(i%2)g.drawImage(sheet,0,349,395,336,-22,-len*.39,len,len*.78)
   else{
    g.scale(-1,1)
    g.drawImage(sheet,265,607,759,417,-len,-len*.295,len+22,len*.59)
   }
   g.restore()
  }
 })
 leafMap.wrapS=leafMap.wrapT=T.ClampToEdgeWrapping
 // Lambert: leaves are fully matt, and the cards overlap many layers deep, so the
 // cheaper shader matters (measured: foliage was the most expensive part of the frame).
 const foliage=new T.MeshLambertMaterial({map:leafMap,alphaTest:.27,vertexColors:true})
 // Wind strength increases along the spine of a frond. Bend only foliage,
 // leaving the trunk and the point where each frond attaches stationary.
 function breeze(mat,palm){
  mat.side=T.DoubleSide
  mat.onBeforeCompile=shader=>{
   plantNormals(shader)
   shader.uniforms.windTime=windTime
   // Forward scattering through sunlit leaf tips, strongest in backlight.
   shader.uniforms.toSun={value:sunDir}
   shader.fragmentShader='uniform vec3 toSun;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 lightView=mat3(viewMatrix)*toSun;
    float through=pow(max(0.,dot(-normalize(vViewPosition),lightView)),6.);
    float rim=1.-abs(dot(normal,normalize(vViewPosition)));
    outgoingLight+=diffuseColor.rgb*vec3(1.48,.93,.34)*through*(.14+.92*rim);
    #include <opaque_fragment>
   `)
   shader.vertexShader='uniform float windTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    float phase=.48*position.x+.31*position.z;
    float gust=sin(windTime*1.35+phase)+.38*sin(windTime*3.1+phase*2.7);
    float amount=${palm?'uv.y*uv.y*.14':'.036'};
    transformed+=amount*vec3(gust,.4*cos(windTime*1.75+phase),.6*gust);
   `)
  }
  mat.customProgramCacheKey=()=>palm?'palmWind':'leafWind'
 }
 breeze(foliage,false)
 // Foliage = alpha-tested leaf cards around each canopy blob. Normals point away from the
 // blob centre so a crown shades as one soft volume. Use a separate layout seed.
 let leafSeed=11
 const rnd=()=>(leafSeed=leafSeed*16807%2147483647)/2147483647
 const F={pos:[],nor:[],uv:[],col:[],index:[]}
 const cq=new T.Vector3(),ct=new T.Vector3(),cb=new T.Vector3(),cn=new T.Vector3()
 const corners=[[-1,-1],[1,-1],[1,1],[-1,1]]
 function card(x,y,z,nx,ny,nz,size,shade,tint){
  cn.set(nx,ny,nz).normalize()
  cq.set(nx+(rnd()-.5)*1.5,ny+(rnd()-.5)*1.5,nz+(rnd()-.5)*1.5).normalize()
  ct.set(rnd()-.5,rnd()-.5,rnd()-.5).cross(cq).normalize()
  cb.crossVectors(cq,ct)
  const offset=F.pos.length/3
  for(const i of [0,1,2,0,2,3])F.index.push(offset+i)
  for(const [u,v] of corners){
   F.pos.push(x+(ct.x*u+cb.x*v)*size,y+(ct.y*u+cb.y*v)*size,z+(ct.z*u+cb.z*v)*size)
   F.nor.push(cn.x,cn.y,cn.z)
   F.uv.push(u*.5+.5,v*.5+.5)
   F.col.push(tint[0]*shade,tint[1]*shade,tint[2]*shade)
  }
 }
 function crown(x,y,z,r,tint,density,background=false){
  const n=Math.round(48*density*(r/1.7)**2)
  for(let k=0;k<n;k++){
   const u=rnd()*2-1,a=rnd()*2*PI,q=sqrt(1-u*u),dx=q*cos(a),dz=q*sin(a),d=r*(.55+.67*rnd())
   // darker underneath and inside, as if the crown shadowed itself
   const shade=(.5+.5*(u*.5+.5))*(.82+.36*rnd())
   card(x+dx*d,y+u*d*.72,z+dz*d,dx,u+.3,dz,r*(.46+.31*rnd())/sqrt(density),shade,tint)
  }
  const g=new T.IcosahedronGeometry(r*.43,0);g.scale(1,.72,1);g.translate(x,y,z);cores.push(g)
  if(background||qualityLevel.samples)return
  const b=new T.IcosahedronGeometry(r*.81,x>SB+28||!qualityLevel.samples?0:1);b.scale(1,.72,1);b.translate(x,y,z);blobs.push(b)
 }
 const up=new T.Vector3(0,1,0),bd=new T.Vector3(),bq=new T.Quaternion()
 function branch(x0,y0,z0,x1,y1,z1,r){
  const start=new T.Vector3(x0,y0,z0),end=new T.Vector3(x1,y1,z1)
  const reach=start.distanceTo(end)
  const bend=sin(x1*37+z1*21)*min(.27,reach*.18)
  const mid=start.clone().lerp(end,.5)
  mid.x+=bend;mid.z-=bend*.6;mid.y-=reach*.08
  const curve=new T.QuadraticBezierCurve3(start,mid,end)
  const distant=x0>SB+27||abs(z0)>23
  const simplify=distant||!qualityLevel.samples
  const segments=simplify?2:r>.1?5:3,sides=simplify?5:r>.1?9:6
  const g=new T.TubeGeometry(curve,segments,1,sides,false)
  const {position,normal,uv}=g.attributes
  for(let i=0;i<position.count;i++){
   const t=uv.getX(i),v=uv.getY(i)
   const radius=r*(1.-t*.57+.12*cos(6*PI*v+t)+.24*(1-t)**8)
   const p=curve.getPointAt(t)
   p.addScaledVector(bd.fromBufferAttribute(normal,i),radius)
   position.setXYZ(i,p.x,p.y,p.z)
   uv.setXY(i,v,t*reach/1.81)
  }
  trunks.push(g)
 }
 const tints=[[1.24,1.12,.88],[.87,1.09,.94],[1.02,1.12,.81]],pineTint=[.54,.8,.82]
 // positions in path coordinates (s, n)
 function tree(ps,pn,s=1,kind=0){
  const [x,z]=toWorld(ps,pn)
  if(pathDist(x,z)<3.6*s)return
  const y=surf(x,z).y-.05
  canopyShade(x,z,2.8*s,.8)
  if(ps>SB+6){
   for(let j=1;j<=6;j++)canopyShade(x-j*1.55*s,z-j*.1*s,(.8+.41*j)*s,.42)
  }
  const density=ps>SB+30?.38:1      // far trees: fewer, larger cards
  if(kind===2){
   const t=new T.CylinderGeometry(.12*s,.18*s,3*s,9);t.translate(x,y+1.5*s,z);trunks.push(t)
   for(let k=0;k<3;k++){
    const R=(2.1-k*.55)*s,hh=2.6*s,base=y+(2.6+k*1.5)*s-hh/2
    const c=new T.ConeGeometry(R*.5,hh,8);c.translate(x,base+hh/2,z);cores.push(c)
    if(!qualityLevel.samples){
     const b=new T.ConeGeometry(R*.85,hh,8);b.translate(x,base+hh/2,z);blobs.push(b)
    }
    const n=Math.round(46*density)
    for(let j=0;j<n;j++){
     const h=rnd()**1.4,a=rnd()*2*PI,rad=R*(1-h)*(.72+.34*rnd())
     card(x+cos(a)*rad,base+h*hh-.1*s,z+sin(a)*rad,cos(a),.75,sin(a),R*(.3+.14*rnd())/sqrt(density),(.55+.45*h)*(.8+.4*rnd()),pineTint)
    }
   }
   return
  }
  // A forked, tapering trunk. Offset each secondary crown along its own
  // scaffold limb rather than placing all the foliage over a straight pole.
  const h=(kind?4.5:8)*s
  const mx=x+(rnd()-.5)*s*.66,mz=z+(rnd()-.5)*s*.66,my=y+h*.46
  branch(x,y-.22,z,mx,my,mz,.245*s)
  const n=kind?4:7,tint=tints[kind?1:Math.floor(rand()*2)*2]
  for(let k=0;k<n;k++){
   const r=(kind?1.52:1.26+rand()*.83)*s
   const bx=x+(rand()-.5)*3.9*s,by=y+h*(kind?.88:.68)+rand()*h*(kind?.35:.48),bz=z+(rand()-.5)*3.9*s
   const jx=mx+(bx-mx)*.72,jy=my+(by-my)*.39,jz=mz+(bz-mz)*.72
   const fork=.05+.52*(k/n)
   branch(mx+(x-mx)*fork*.08,my-h*fork*.14,mz+(z-mz)*fork*.08,jx,jy,jz,.114*s)
   branch(jx,jy,jz,bx,by,bz,.072*s)
   crown(bx,by,bz,r,tint,density)
   if(density===1){
    const a=2.4*k,fx=bx+cos(a)*r*.96,fz=bz+sin(a)*r*.96
    branch(jx,jy,jz,fx,by-r*.18,fz,.047*s)
    crown(fx,by-r*.18,fz,r*.63,tint,.83)
   }
  }
 }
 tree(-2.2,8.5,1.1,1);tree(-13.5,-9,1.2);tree(-23,7,1);tree(-19,-6,1.3);tree(-28,15,.9,2);tree(-16,-17,1.1,1)
 tree(5,10.5,.9,1);tree(9,-11,1);tree(6,-13,.8,2);tree(15,12,1.1,1);tree(17,-10,1.2)
 for(let i=0;i<46;i++){
  const x=SB+9.4+rand()*65,z=(rand()-.5)*110
  if(z>-1&&z<5)continue
  tree(x,z,.8+rand()*.6,Math.floor(rand()*3))
 }
 // Separate random stream so roadside planting cannot move existing palms.
 function streetTree(x,z,scale){
  const y=hillY(x,z)
  branch(x,y-.25,z,x+.25,y+3.1*scale,z,.18*scale)
  for(let k=0;k<5;k++){
   const a=k*2.4+.12*x
   const radius=scale*(k===4?.4:1.55)
   const px=x+radius*cos(a),pz=z+radius*sin(a)
   const py=y+scale*(k===4?6.75:4.65+rnd()*1.25)
   branch(x+.21,y+2.55*scale,z,px,py,pz,.085*scale)
   crown(px,py,pz,scale*(1.55+.58*rnd()),tints[k%3],.53,true)
  }
 }
 for(const [x,z,r] of [[-36,-33,1.05],[-33,-21,.89],[-37,-3,1.25],[-31,12,.84],[-38,23,1.18],[-22,-39,1.12],[-4,-35,.92],[12,-42,1.31],[26,-38,.96],[45,-39,1.25]])streetTree(x,z,r)
 // Irregular clusters of evergreen shrubs break up the foundations.
 for(let i=0;i<88;i++){
  const x=i<40?-39+rnd()*2:(i-40)*1.78-33,z=i<40?i*1.72-38:-42+rnd()*2
  if(rnd()<.2)continue
  const r=.78+rnd()*.82
  crown(x,hillY(x,z)+.43*r,z,r,tints[1],.54,true)
 }
 add(mergeGeometries(trunks),bark);add(mergeGeometries(cores),core)
 function buildFoliage(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(F.pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(F.nor,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(F.uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(F.col,3))
  g.setIndex(F.index)
  foliageMesh=add(g,foliage)
  // Only a subset of the crown casts shadows. Keep the same silhouette and
  // holes as the photographed branches, with no second set of vertex buffers.
  foliageMesh.castShadow=false
  let proxy
  if(qualityLevel.samples){
   const casts=new T.BufferGeometry(),faces=[]
   for(const name of ['position','normal','uv'])casts.setAttribute(name,g.attributes[name])
   const stride=qualityLevel.detail?3:5
   for(let i=0;i<F.index.length;i+=6*stride){
    const k=F.index[i]*3,x=F.pos[k],z=F.pos[k+2]
    if(x>50||abs(z-.065*x)>29)continue
    faces.push(...F.index.slice(i,i+6))
   }
   casts.setIndex(faces)
   proxy=add(casts,new T.MeshBasicMaterial({map:leafMap,alphaTest:.32,side:T.DoubleSide}))
  }else proxy=add(mergeGeometries(blobs),new T.MeshBasicMaterial())
  proxy.layers.set(2)
  sun.shadow.camera.layers.enable(2)
  proxy.receiveShadow=false
 }
 // street lamp and sign post at the top, utility pole like the reference photo (path coords)
 // Palms: own RNG and meshes, so the seeded park layout is untouched. A curved, slender
 // trunk and a crown of arched frond ribbons (a shallow inverted V).
 {
  let seedP=31
  const r=()=>(seedP=seedP*16807%2147483647)/2147483647
  const frondMap=canvasTexture(256,1024,(g,w,h)=>{
   const n=130,half=t=>w*.47*Math.sin(PI*min(1,.14+.8*t))**.7
   // solid tapered blade under the leaflets, so the frond survives mip-mapping at a distance
   g.fillStyle='#2f4a1f';g.beginPath();g.moveTo(w/2,h)
   for(let i=0;i<=40;i++)g.lineTo(w/2+half(i/40)*.22,h*(1-i/40))
   for(let i=40;i>=0;i--)g.lineTo(w/2-half(i/40)*.22,h*(1-i/40))
   g.fill()
   g.lineCap='round'
   for(let i=0;i<n;i++){
    const t=i/n,y=h*(1-t)-6,len=half(t)*(.59+.41*r())
    g.strokeStyle=`hsl(${80+r()*28},${36+r()*18}%,${19+r()*15}%)`
    g.lineWidth=4+r()*2.9
    for(const side of [-1,1]){g.beginPath();g.moveTo(w/2,y);g.quadraticCurveTo(w/2+side*len*.66,y-len*.52,w/2+side*len,y-len*(.52+.29*sin(i*.36+side))-4);g.stroke()}
   }
   g.strokeStyle='#75793c';g.lineWidth=5;g.beginPath();g.moveTo(w/2,h);g.lineTo(w/2,14);g.stroke()
  })
  frondMap.wrapS=frondMap.wrapT=T.ClampToEdgeWrapping
  const P=[],N=[],U=[],C=[],stems=[],SEG=6
  const frond=(cx,cy,cz,az,pitch,L,W,col)=>{
   const dx=cos(az),dz=sin(az),sx=-dz,sz=dx,rows=[]
   for(let k=0;k<=SEG;k++){
    const t=k/SEG,out=L*t*cos(pitch)*(1-.12*t),rise=L*(t*sin(pitch)-.5*t*t)
    // slope of the spine, for a normal that follows the arch
    const sl=(L*(sin(pitch)-t))/(L*cos(pitch)*(1-.24*t)||1e-3)
    const nl=Math.hypot(sl,1.6)
    rows.push({x:cx+dx*out,y:cy+rise,z:cz+dz*out,t,n:[-dx*sl/nl,1.6/nl,-dz*sl/nl]})
   }
   const vert=(q,side)=>{
    P.push(q.x+sx*W*side,q.y-abs(side)*W*.32,q.z+sz*W*side)
    N.push(...q.n);U.push(side*.5+.5,q.t);C.push(...col)
   }
   for(let k=0;k<SEG;k++)for(const [s0,s1] of [[-1,0],[0,1]]){
    const a=rows[k],b=rows[k+1]
    for(const [q,s] of [[a,s0],[a,s1],[b,s1],[a,s0],[b,s1],[b,s0]])vert(q,s)
   }
  }
  const palm=(x,z,h)=>{
   if(pathDist(x,z)<.9)return
   const y=surf(x,z).y-.05,lean=r()*PI*2,bend=(.5+r()*1.5)*h/10,n=8
   const at=t=>[x+cos(lean)*bend*t*t,y+h*t,z+sin(lean)*bend*t*t]
   for(let k=0;k<n;k++){
    const p=at(k/n),q=at((k+1)/n),rad=t=>.12+.07*(1-t)+(t<.01?.07:0)
    bd.set(q[0]-p[0],q[1]-p[1],q[2]-p[2])
    const g=new T.CylinderGeometry(rad((k+1)/n),rad(k/n),bd.length()+.03,9)
    const uv=g.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setY(i,(k+uv.getY(i))*h/(n*1.86))
    g.applyQuaternion(bq.setFromUnitVectors(up,bd.normalize()))
    stems.push(g.translate((p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2))
   }
   const [tx,ty,tz]=at(1),count=27,turn=r()*PI*2
   stems.push(new T.IcosahedronGeometry(.3,1).scale(1,1.5,1).translate(tx,ty,tz))
   for(let i=0;i<count;i++){
    const age=i/(count-1),k=(.72+.5*(1-age))*(.85+.3*r())
    const col=age>.86?[.95*k,.72*k,.34*k]:[.82*k,.95*k,.6*k]
    frond(tx,ty+.25,tz,turn+i*2.4+r()*.4,1.2-1.75*age+(r()-.5)*.25,(2.9+r()*.8)*h/10,.52*h/10,col)
   }
  }
  // the street at the top (both kerbs, the head of the stairs stays open)
  for(let a=-41;a<=41;a+=9){
   if(abs(a+1)>6)palm(...roadPoint(a+r()*1.5,1.35),9.5+r()*3)
   palm(...roadPoint(a+4+r()*1.5,12.9),9.5+r()*3.5)
  }
  // the foot of the stairs and the edge of the car park
  for(const [s,n] of [[SB+4,7.5],[SB+2,-11],[SB+14,10],[SB+15,-11]])palm(...toWorld(s,n),9+r()*3)
  for(let x=SB+40;x<SB+79;x+=7.6)palm(x+r(),-3.6,10+r()*3)
  add(mergeGeometries(stems),new T.MeshStandardMaterial({...palmScan,normalScale:new T.Vector2(.75,.75),roughness:.93}))
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(P,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(N,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(U,2))
  g.setAttribute('color',new T.Float32BufferAttribute(C,3))
  const fronds=new T.MeshLambertMaterial({map:frondMap,alphaTest:.4,vertexColors:true})
  breeze(fronds,true)
  add(g,fronds).receiveShadow=false
 }
 // Drought-tolerant planting in clusters outside the two grind lines.
 // A folded blade has a brighter rim, a dusty centre and a dark base.
 {
  let state=348
  const r=()=>(state=state*16807%2147483647)/2147483647
  const P=[],C=[],indices=[],rocks=[],bushes=[],blades=[]
  let gardenSeed=2026
  const noise=()=>(gardenSeed=gardenSeed*16807%2147483647)/2147483647
  const up=new T.Vector3(0,1,0)
  // Sample the local gradient, keeping shrubs more upright than stones.
  function plant(list,x,z,yaw,w,h,tilt,depth){
   const e=.16,n=new T.Vector3(hillY(x-e,z)-hillY(x+e,z),2*e,hillY(x,z-e)-hillY(x,z+e)).normalize()
   const q=new T.Quaternion().setFromUnitVectors(up,n.lerp(up,1-tilt).normalize())
   q.multiply(new T.Quaternion().setFromAxisAngle(up,yaw))
   list.push(new T.Matrix4().compose(new T.Vector3(x,hillY(x,z)-depth,z),q,new T.Vector3(w,h,w)))
  }
  function batch(geo,material,list,cast){
   const mesh=new T.InstancedMesh(geo,material,list.length)
   list.forEach((matrix,i)=>{
    mesh.setMatrixAt(i,matrix)
    const dry=noise()
    mesh.setColorAt(i,new T.Color(.75+.46*dry,.86+.13*dry,.84-.28*dry))
   })
   mesh.castShadow=cast
   mesh.receiveShadow=true
   scene.add(mesh)
   return mesh
  }
  for(const [ps,pn,count] of [[1.1,6.6,15],[3.3,-7,11],[7.3,5.6,9],[10.6,-5.7,14],[14,7,9],[17,-7,14],[18.4,5.9,10],[22,9,13],[25,-9,12],[32,13,16]]){
   for(let j=0;j<count;j++){
    const [x,z]=toWorld(ps+(r()-.5)*3,pn+(r()-.5)*3.9)
    const size=.32+r()**2*.65,y=hillY(x,z)
    if(pathDist(x,z)<.7||streetOffset(x,z)>-.5)continue
    canopyShade(x,z,size*.98,.68)
    if(bermudaScan){
     for(let k=0;k<(qualityLevel.detail?11:6);k++){
      const a=noise()*PI*2,d=size*(.35+noise()*.78)
      const bx=x+cos(a)*d,bz=z+sin(a)*d
      if(pathDist(bx,bz)<.18||streetOffset(bx,bz)>-.08||abs(toPath(bx,bz)[1])<WALL_OUT+.24)continue
      plant(blades,bx,bz,a,2.1+noise()*2,1.1+noise()*1.7,.67,.013)
     }
    }
    if(j%4===0){
     const yaw=r()*PI
     if(stoneScan)plant(rocks,x,z,yaw,size*8.6,size*(9+noise()*4),1,.046*size)
     else rocks.push(new T.DodecahedronGeometry(size*.59,1).scale(1,.54,.73).rotateY(yaw).translate(x,y,z))
     continue
    }
    const shrub=bushScan&&(j===1||j===6&&qualityLevel.samples)
    if(shrub){
     const s=.53+size*.88
     plant(bushes,x,z,noise()*2*PI,s,s*(.65+.32*noise()),.23,.052)
     // Broad, low leaf clusters around the taller shoots, anchored to the slope.
     for(let group=0;group<3;group++){
      const angle=group*2.4+.84*x, radius=s*(group===0?.39:.26)
      const cx=x+group*.18*s*cos(angle),cz=z+group*.18*s*sin(angle)
      const cy=hillY(cx,cz)+radius*.61
      for(let k=0;k<(group?18:32);k++){
       const a=k*2.4,u=rnd()*1.5-.48,h=sqrt(max(0,1-u*u))
       const dx=cos(a)*h,dz=sin(a)*h,d=radius*(.54+.52*rnd())
       card(cx+dx*d,cy+u*d*.82,cz+dz*d,dx,u+.45,dz,radius*(.44+.28*rnd()),
        (.61+.42*u)*(.81+.3*rnd()),[1.52,1.26,.78])
      }
     }
     canopyShade(x,z,s*1.15,.36)
     canopyShade(x-.53*s,z,s,.27)
    }
    const hue=r()
    for(let i=0;i<22;i++){
     if(shrub){r();r();continue} // preserve subsequent planting locations
     const a=i*2.4+r()*.4,f=i/22,dx=cos(a),dz=sin(a)
     const len=size*(.66+r()*.4),reach=len*(.12+f*.79),height=len*(1-f*.84)
     const blade=(u,v)=>{
      const w=len*v*.11*(1-u*u),d=reach*u*u
      const lift=height*u+len*f*sin(PI*u)*.27+abs(w)*.47
      const k=(.22+u*.88)*(1+.43*abs(v))*(.85+.15*dx)
      return [x+dx*d-dz*w,y-.05+lift,z+dz*d+dx*w,(.09+hue*.08)*k,.255*k,(.17-hue*.1)*k]
     }
     const offset=P.length/3
     for(const u of [0,.47,.77])for(const v of [-1,0,1]){
      const [px,py,pz,red,green,blue]=blade(u,v)
      P.push(px,py,pz);C.push(red,green,blue)
     }
     const tip=blade(1,0)
     P.push(tip[0],tip[1],tip[2]);C.push(tip[3],tip[4],tip[5])
     for(let k=0;k<2;k++)for(let m=0;m<2;m++){
      const n=offset+k*3+m
      indices.push(n,n+1,n+3,n+3,n+1,n+4)
     }
     indices.push(offset+6,offset+7,offset+9,offset+7,offset+8,offset+9)
    }
   }
  }
  const plants=new T.BufferGeometry()
  plants.setAttribute('position',new T.Float32BufferAttribute(P,3))
  plants.setAttribute('color',new T.Float32BufferAttribute(C,3))
  plants.setIndex(indices)
  plants.computeVertexNormals()
  add(plants,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  if(stoneScan){
   const [geo,map,normalMap,arm]=stoneScan
   batch(geo,new T.MeshStandardMaterial({map,normalMap,roughnessMap:arm,aoMap:arm,aoMapIntensity:.72}),rocks,true)
  }else add(mergeGeometries(rocks),new T.MeshStandardMaterial({...cement,color:0xc19885,roughness:.96}))
  function vegetation([geo,map,alphaMap],list,isGrass){
   const mat=new T.MeshLambertMaterial({map,alphaMap,alphaTest:isGrass?.31:.44,side:T.DoubleSide})
   const colors=[],v=geo.attributes.position
   for(let i=0;i<v.count;i++){
    const t=smooth(v.getY(i),0,isGrass?.106:1.04)
    const light=(.55+.81*t)*(isGrass?1.24:1)
    colors.push(light,light*(isGrass?1:1.26),light*.93)
    if(isGrass)geo.attributes.normal.setXYZ(i,0,1,0)
   }
   geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
   mat.vertexColors=true
   mat.customProgramCacheKey=()=>isGrass?'park-grass':'park-shrub'
   mat.onBeforeCompile=sh=>{
    if(isGrass){
     plantNormals(sh)
     // The source is black outside the alpha mask. Compensate for coverage lost to mip filtering.
     sh.fragmentShader=sh.fragmentShader.replace('#include <alphamap_fragment>',`
      #include <alphamap_fragment>
      diffuseColor.rgb=max(diffuseColor.rgb/max(diffuseColor.a,.32),vec3(.066,.082,.026));
     `)
    }
    sh.uniforms.windTime=windTime
    sh.vertexShader='uniform float windTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     vec3 anchor=instanceMatrix[3].xyz;
     float phase=windTime*1.35+dot(anchor.xz,vec2(.48,.31));
     float bend=clamp(position.y*${isGrass?'9.':'1.'},0.,1.);
     transformed.xz+=bend*bend*${isGrass?'.006':'.036'}*vec2(sin(phase),.46*cos(phase*1.4));
    `)
   }
   batch(geo,mat,list,!isGrass&&!!qualityLevel.detail)
  }
  if(bushScan)vegetation(bushScan,bushes,false)
  if(bermudaScan)vegetation(bermudaScan,blades,true)
 }
 buildFoliage()
 // Street furniture, merged per material: lamps along the street, globe lamps in the park.
 // The heads only glow (bloom picks them up); no real lights, the sun does the lighting.
 {
  const dark=[],glow=[]
  const streetLamp=(a,b,dir)=>{
   const [x,z]=roadPoint(a,b),[x1,z1]=roadPoint(a,b+dir),ax=x1-x,az=z1-z,turn=-Math.atan2(az,ax)
   dark.push(new T.CylinderGeometry(.06,.1,7,10).translate(x,H+3.5,z),new T.CylinderGeometry(.15,.18,.5,10).translate(x,H+.25,z))
   dark.push(new T.BoxGeometry(1.8,.07,.07).rotateZ(.12).rotateY(turn).translate(x+ax*.9,H+7.05,z+az*.9))
   dark.push(new T.BoxGeometry(.72,.1,.28).rotateY(turn).translate(x+ax*2,H+7.16,z+az*2))
   glow.push(new T.BoxGeometry(.52,.03,.2).rotateY(turn).translate(x+ax*2,H+7.1,z+az*2))
  }
  for(let a=-36;a<=36;a+=18){streetLamp(a+4.5,2.0,1);streetLamp(a-4.5,12.2,-1)}
  const globeLamp=(s,n)=>{
   if(pathDist(...toWorld(s,n))<.5)return
   const [x,z]=toWorld(s,n),y=surf(x,z).y
   canopyShade(x,z,.56,.82)
   dark.push(new T.CylinderGeometry(.045,.06,3.1,10).translate(x,y+1.55,z),new T.CylinderGeometry(.11,.14,.35,10).translate(x,y+.17,z))
   dark.push(new T.CylinderGeometry(.1,.07,.12,10).translate(x,y+3.15,z),new T.ConeGeometry(.16,.12,10).translate(x,y+3.68,z))
   glow.push(new T.SphereGeometry(.21,14,10).translate(x,y+3.42,z))
  }
  for(const [s,n] of [[SB+2.2,5.6],[SB+2.2,-5.6],[SB+11,6.5],[SB+11,-6.5],[SB+21,8],[SB+21,-8]])globeLamp(s,n)
  add(mergeGeometries(dark),new T.MeshStandardMaterial({color:0x1d2326,metalness:.6,roughness:.45}))
  add(mergeGeometries(glow),new T.MeshBasicMaterial({color:new T.Color(2.6,1.9,1.15)}),false)
 }
 // Benches and litter bins beside the park paths and on the far pavement of the street.
 {
  const wood=[],metal=[]
  const bench=(x,y,z,fx,fz)=>{
   canopyShade(x,z,1.35,.67)
   const turn=Math.atan2(fx,fz),put=(g,list)=>list.push(g.rotateY(turn).translate(x,y,z))
   for(const sz of [-.14,0,.14])put(new T.BoxGeometry(1.7,.035,.115).translate(0,.45,sz),wood)
   for(const sy of [.66,.82])put(new T.BoxGeometry(1.7,.11,.035).rotateX(-.2).translate(0,sy,-.25-(sy-.66)*.2),wood)
   for(const sx of [-.72,.72]){
    put(new T.BoxGeometry(.05,.43,.42).translate(sx,.215,0),metal)
    put(new T.BoxGeometry(.05,.5,.05).rotateX(-.2).translate(sx,.68,-.27),metal)
   }
  }
  const bin=(x,y,z)=>metal.push(new T.CylinderGeometry(.24,.2,.8,14).translate(x,y+.4,z),new T.CylinderGeometry(.26,.26,.05,14).translate(x,y+.82,z))
  for(const [s,n] of [[SB+11,7.4],[SB+11,-7.4],[SB+21,8.9],[SB+21,-8.9]]){
   const [x,z]=toWorld(s,n),f=phi(s),k=n>0?1:-1,y=surf(x,z).y
   const [bx,bz]=toWorld(s+1.5,n)
   if(pathDist(x,z)<1.2||pathDist(bx,bz)<.5)continue
   bench(x,y,z,sin(f)*k,-cos(f)*k)
   bin(bx,surf(bx,bz).y,bz)
  }
  for(const a of [-14,9,29]){
   const [x,z]=roadPoint(a,13.5),[x1,z1]=roadPoint(a,12.5),[bx,bz]=roadPoint(a+1.6,13.5)
   bench(x,H,z,x1-x,z1-z)
   bin(bx,H,bz)
  }
  add(mergeGeometries(wood),new T.MeshStandardMaterial({color:0x8a623c,roughness:.8}))
  add(mergeGeometries(metal),new T.MeshStandardMaterial({color:0x20282a,metalness:.55,roughness:.5}))
 }
 const pole=new T.MeshStandardMaterial({color:0x7d8287,metalness:.5,roughness:.5})
 function place(ps,pn,build){
  const g=new T.Group(),[x,z]=toWorld(ps,pn)
  g.position.set(x,H,z);g.rotation.y=-phi(ps)
  build(g);scene.add(g)
  g.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true})
 }
 const part=(g,geo,mat,x,y,z)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m}
 place(-2,-3.4,g=>{
  part(g,new T.CylinderGeometry(.07,.1,7.5,10),pole,0,3.75,0)
  part(g,new T.CylinderGeometry(.045,.045,2.2,8),pole,.9,7.3,0).rotation.z=PI/2-.15
  part(g,new T.BoxGeometry(.6,.12,.28),new T.MeshStandardMaterial({color:0x303438,roughness:.5}),1.95,7.4,0)
 })
 // Painted timber park entrance. The two faces are readable from the street and the park.
 const parkSign=canvasTexture(1024,384,(g,w,h)=>{
  g.fillStyle='#103a3e';g.fillRect(0,0,w,h)
  g.strokeStyle='#f8c679';g.lineWidth=6;g.strokeRect(16,16,w-32,h-32)
  g.fillStyle='#ffae65';g.beginPath();g.arc(168,185,97,0,2*PI);g.fill()
  g.fillStyle='#103a3e'
  for(let j=0;j<6;j++)g.fillRect(65,185+j*16,208,3+j*1.6)
  g.beginPath();g.moveTo(45,235);g.lineTo(120,160);g.lineTo(167,212);g.lineTo(217,141);g.lineTo(279,224);g.lineTo(279,247);g.lineTo(45,247);g.fill()
  g.textAlign='center';g.fillStyle='#8fe4cc';g.font='700 36px Arial';g.fillText('C I T Y   O F   L A   M E S A',631,95)
  g.fillStyle='#fff0ce';g.font='bold 122px Georgia';g.fillText('La Mesita',629,232)
  g.font='bold 52px Arial';g.fillText('P  A  R  K',631,313)
 })
 const timber=new T.MeshStandardMaterial({map:trunkScan.map,color:0xbb906e})
 const lettering=new T.MeshStandardMaterial({map:parkSign,bumpMap:trunkScan.map,bumpScale:.00085,roughness:.65,emissiveMap:parkSign,emissive:0x57534c})
 place(1.3,6.65,g=>{
  g.position.y=surf(g.position.x,g.position.z).y
  g.rotation.y-=.14
  for(const z of [-1.52,1.52])part(g,new T.BoxGeometry(.19,2.65,.19),timber,0,.94,z)
  part(g,new T.BoxGeometry(.23,1.53,3.98),timber,0,1.32,0)
  for(const side of [-1,1])part(g,new T.PlaneGeometry(3.84,1.44),lettering,side*.117,1.32,0).rotation.y=side*PI/2
 })
 const hours=canvasTexture(256,320,(g,w,h)=>{
  g.fillStyle='#ede8d6';g.fillRect(0,0,w,h)
  g.lineWidth=7;g.strokeStyle='#993c33';g.strokeRect(10,10,w-20,h-20)
  g.fillStyle='#993c33';g.textAlign='center';g.font='900 53px Arial'
  g.fillText('NO',128,82);g.font='900 41px Arial';g.fillText('PARKING',128,131)
  g.fillStyle='#163a42';g.font='bold 30px Arial'
  g.fillText('10 PM – 6 AM',128,195);g.font='bold 23px Arial';g.fillText('DAILY',128,236);g.fillRect(39,263,178,9)
 })
 place(-1.6,3.15,g=>{
  part(g,new T.CylinderGeometry(.035,.035,3,8),pole,0,1.5,0)
  part(g,new T.BoxGeometry(.04,.75,.6),pole,-.06,2.7,0)
  part(g,new T.PlaneGeometry(.6,.75),new T.MeshBasicMaterial({map:hours}),-.082,2.7,0).rotation.y=-PI/2
 })
 place(-12.2,-12,g=>{
  const wood=new T.MeshStandardMaterial({color:0x6b5a46,roughness:.95})
  part(g,new T.CylinderGeometry(.13,.16,11,8),wood,0,5.5,0)
  part(g,new T.BoxGeometry(.14,.14,2.6),wood,0,10.3,0)
 })
 // parked cars beyond the park lawn
 // Parked cars: extruded side profile, glass cabin, wheels and lights; merged per material,
 // the paint colour is a vertex colour.
 {
  let seedC=77
  const r=()=>(seedC=seedC*16807%2147483647)/2147483647
  const outline=pts=>{const s=new T.Shape();pts.forEach(([x,y],i)=>s[i?'lineTo':'moveTo'](x,y));return s}
  const slab=(pts,width,bevel)=>new T.ExtrudeGeometry(outline(pts),{depth:width-bevel*2,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,curveSegments:1}).translate(0,0,-(width-bevel*2)/2)
  const paintParts=[],paintCol=[],glassParts=[],tyres=[],tail=[],head=[],alloy=[]
  const colors=[0x335357,0x9a4133,0xe3e1da,0x25272a,0xa99b83,0xb9bcc0,0x68434a,0x304662,0x722826]
  const car=(x,y,z,turn)=>{
   const tall=.95+r()*.3,long=.94+r()*.14,col=new T.Color(colors[Math.floor(r()*colors.length)])
   const put=(g,list)=>{g.scale(long,1,1).rotateY(turn).translate(x,y,z);list.push(g);return g}
   const body=[
    slab([[-2.2,.3],[2.2,.3],[2.26,.58],[2.12,.76],[.95,.86*tall],[-1.5,.9*tall],[-2.16,.84*tall],[-2.26,.58]],1.84,.07),
    new T.BoxGeometry(1.25,.05,1.42).translate(-.34,1.4*tall+.02,0).toNonIndexed()
   ]
   for(const side of [-1,1]){
    body.push(new T.BoxGeometry(.089,.55*tall,.055).translate(-.38,1.14*tall,.804*side))
    body.push(new T.BoxGeometry(.22,.098,.16).translate(.69,.94*tall,.937*side))
    for(const wx of [-1.36,1.36]){
     put(new T.CylinderGeometry(.206,.206,.025,14,1,true).rotateX(PI/2).translate(wx,.33,.954*side),tyres)
     put(new T.CircleGeometry(.196,14).rotateY(side<0?PI:0).translate(wx,.33,.968*side),alloy)
     put(new T.CircleGeometry(.106,8).rotateY(side<0?PI:0).translate(wx,.33,.97*side),tyres)
    }
    for(const wx of [-1.02,-.05])put(new T.BoxGeometry(.18,.028,.028).translate(wx,.754*tall,.925*side),alloy)
   }
   for(const g of body){put(g,paintParts);for(let i=0;i<(g.index?.count??g.attributes.position.count);i++)paintCol.push(col.r,col.g,col.b)}
   put(slab([[-1.5,.88*tall],[.92,.85*tall],[.3,1.4*tall],[-.98,1.41*tall]],1.6,.05),glassParts)
   for(const wx of [-1.36,1.36])for(const wz of [-.84,.84])put(new T.CylinderGeometry(.33,.33,.22,16).rotateX(PI/2).translate(wx,.33,wz),tyres)
   // Follow the sloped bumper faces. Keep the lenses proud of the extrusion bevel.
   for(const side of [-1,1]){
    put(new T.BoxGeometry(.092,.15,.46).rotateZ(-.32).translate(-2.30,.677,.61*side),tail)
    put(new T.BoxGeometry(.11,.122,.46).rotateZ(.59).translate(2.278,.657,.61*side),head)
    put(new T.BoxGeometry(.038,.148,.327).translate(2.335*side,.49,0),head)
    put(new T.BoxGeometry(.045,.064,1.52).translate(2.294*side,.338,0),tyres)
   }
   put(new T.BoxGeometry(.084,.242,.788).translate(2.30,.555,0),tyres)
   put(new T.BoxGeometry(.023,.026,.833).translate(2.342,.678,0),alloy)
  }
  // car park at the foot of the park (two bays left empty)
  for(let i=0;i<12;i++)if(i!==3&&i!==8)car(SB+42.5+i*3.05,.02,-14+(r()-.5)*.5,PI/2+(r()<.3?PI:0)+(r()-.5)*.06)
  // parked along the far kerb of the street at the top (the near side and the run-up in the middle stay clear)
  for(const [a,b] of [[-36.5,10.45],[-31,10.45],[-25.2,10.45],[-17,10.45],[19,10.45],[24.8,10.45],[34,10.45]]){
   const [x,z]=roadPoint(a,b),[x1,z1]=roadPoint(a+1,b)
   car(x,H-.004,z,-Math.atan2(z1-z,x1-x)+(b>7?PI:0))
  }
  const paintGeo=mergeGeometries(paintParts)
  paintGeo.setAttribute('color',new T.Float32BufferAttribute(paintCol,3))
  add(paintGeo,new T.MeshStandardMaterial({vertexColors:true,metalness:.45,roughness:.28}))
  add(mergeGeometries(glassParts),new T.MeshStandardMaterial({color:0x0b1016,metalness:.9,roughness:.08}))
  add(mergeGeometries(alloy),new T.MeshStandardMaterial({color:0x9e9c94,metalness:.74,roughness:.36}),false).receiveShadow=true
  add(mergeGeometries(tyres),new T.MeshStandardMaterial({color:0x121212,roughness:.9}))
  add(mergeGeometries(tail),new T.MeshBasicMaterial({color:new T.Color(.48,.025,.014)}),false)
  add(mergeGeometries(head),new T.MeshStandardMaterial({color:0xe8ecef,metalness:.3,roughness:.15}),false)
 }
 add(boxGeo(SB+39,SB+79,-.4,.02,-24,-5),asphalt)
 // Far field: flat city ground, a belt of tree crowns that hides its edge, and a hazy
 // downtown skyline down the slope. Each is one merged mesh without shadows.
 {
  let fs=23
  const r=()=>(fs=fs*16807%2147483647)/2147483647
  add(new T.RingGeometry(74,520,48).rotateX(-PI/2),new T.MeshLambertMaterial({color:0x56633a}),false).position.set(15,-.5,0)
  // The park boundary is over 100 m away. Bake four different canopies
  // from the same sprays as the foreground, with stems and gaps between limbs.
  const beltMap=canvasTexture(2048,512,(g)=>{
   let state=251
   const random=()=>(state=state*16807%2147483647)/2147483647
   for(let j=0;j<4;j++){
    g.save()
    g.translate(512*j,0)
    g.lineCap='round'
    g.strokeStyle='#40392c';g.lineWidth=14
    g.beginPath();g.moveTo(256,512);g.lineTo(244,266);g.stroke()
    for(let b=0;b<12;b++){
     const x=88+random()*330,y=105+random()*135+abs(x-256)*.45
     g.strokeStyle='#373224';g.lineWidth=4
     g.beginPath();g.moveTo(249,376);g.quadraticCurveTo(x,y+76,x,y);g.stroke()
     for(let k=0;k<16;k++){
      const size=80+random()*95
      g.drawImage(leafMap.image,x-size/2+random()*74-37,y-size/2+random()*82-41,size,size)
     }
    }
    g.restore()
   }
  })
  beltMap.wrapS=beltMap.wrapT=T.ClampToEdgeWrapping
  const belt=[],colors=[]
  for(let i=0;i<590;i++){
   const a=r()*PI*2,d=103+r()**1.5*88,x=15+cos(a)*d,z=sin(a)*d
   if((x<96&&abs(z)<86)||x<-45)continue
   const h=3.4+r()**1.5*9,w=h*(.68+r()*.73)
   const crown=new T.PlaneGeometry(w,h).toNonIndexed(),uv=crown.attributes.uv
   const k=.14+r()*.27
   for(let j=0;j<uv.count;j++){
    const v=uv.getY(j),shade=k*(.3+v*.78)
    uv.setX(j,(i%4+.03+uv.getX(j)*.94)/4)
    colors.push(shade*.79,shade,shade*.83)
   }
   belt.push(crown.rotateY(-PI/2-a).translate(x,h*.5-.85,z))
  }
  const boundary=mergeGeometries(belt)
  boundary.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  add(boundary,new T.MeshBasicMaterial({map:beltMap,vertexColors:true,alphaTest:.32}),false)
  // Two overlapping ridgelines beyond the city. Small, irregular notches break up
  // the silhouette. Vertex shading keeps the distant chaparral cheap.
  const ridges=[],tones=[]
  for(let layer=0;layer<2;layer++){
   const radius=layer?380:448
   const ridge=a=>{
    const peak=sin(a*9+layer*7)+.42*sin(a*22)+.17*sin(a*49+2*layer)+.06*cos(a*138)
    const y=radius*(.12-.039*layer+.034*peak+.018*cos(4*a)+r()*.004)
    return [15+radius*cos(a),y,radius*sin(a)]
   }
   let p=ridge(0)
   for(let j=1;j<=1200;j++){
    const q=ridge(j*PI/600),shade=(layer?.57:1)*(.93+.07*smooth(p[1]-q[1],-2,2))
    for(const [pt,top] of [[p,0],[p,1],[q,1],[p,0],[q,1],[q,0]]){
     ridges.push(pt[0],top?pt[1]:-3,pt[2])
     const k=shade*(top?1:.47)
     tones.push(.23*k,.18*k,.30*k)
    }
    p=q
   }
  }
  const ridgeGeo=new T.BufferGeometry()
  ridgeGeo.setAttribute('position',new T.Float32BufferAttribute(ridges,3))
  ridgeGeo.setAttribute('color',new T.Float32BufferAttribute(tones,3))
  add(ridgeGeo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),false)

  // Glass, spandrels, recessed windows and evening office lights in one atlas.
  const facade=canvasTexture(1024,1024,(c,w,h)=>{
   for(let style=0;style<4;style++){
    const x0=style*256
    c.fillStyle=['#354453','#a49489','#253347','#646372'][style]
    c.fillRect(x0,0,256,h)
    for(let j=0;j<32;j++){
     const row=r(),lit=r()<.17
     c.fillStyle=style===1?'#594e50':'#152336'
     c.fillRect(x0,j*32,256,style===3?8:3)
     for(let i=0;i<16;i++){
      const glow=r()<(lit?.46:.048)
      const l=17+row*7+(1-j/32)*17+r()*11
      c.fillStyle=glow?(r()<.4?'#ffe89a':'#ffa764'):'hsl('+(205+style*7)+',25%,'+l+'%)'
      const x=x0+i*16,y=j*32
      c.fillRect(x+1,y+4,style===1?10:14,style===1?20:25)
      c.fillStyle='#151b2d77';c.fillRect(x+1,y+4,14,2+r()*6)
      c.fillStyle='#f9b9a555';c.fillRect(x+1,y+29,15,1)
     }
    }
   }
  })
  const blocks=[],tint=[],trim=[],beacons=[]
  function tower(a,d,w,h,style){
   const x=15+cos(a)*d,z=sin(a)*d,turn=r()*.55-.28,depth=w*(.65+r()*.45)
   const part=(width,height,len,y)=>new T.BoxGeometry(width,height,len).rotateY(turn).translate(x,y,z)
   const g=new T.BoxGeometry(w,h+2,depth).toNonIndexed(),{uv,normal}=g.attributes
   const warm=r()*.4,k=.36+r()*.75
   for(let i=0;i<uv.count;i++){
    const along=abs(normal.getX(i)),top=abs(normal.getY(i))
    const windows=min(16,Math.round((along?depth:w)/1.9))
    uv.setXY(i,(style*16+.05+uv.getX(i)*(windows-.1))/64,(uv.getY(i)*max(1,Math.round(h/3.3))+Math.floor(w*7)%29)/32)
    const v=k*(top?.42:along?.61:1.25)
    tint.push(v*(1+warm),v,v*(1-warm))
   }
   blocks.push(g.rotateY(turn).translate(x,h/2-1,z))
   trim.push(part(w+.45,.65,depth+.45,h),part(w*.52,1.3+r()*2,depth*.64,h+.65))
   if(h>54){
    trim.push(part(w*.36,4,depth*.48,h+2.6),part(.35,11,.35,h+6))
    beacons.push(new T.SphereGeometry(.48,6,4).translate(x,h+11.5,z))
   }
   if(style===3)for(let y=4;y<h;y+=6.6)trim.push(part(w+.5,.6,depth+.5,y))
  }
  // Leave a break between clusters for the sunset and a clear line down the stairs.
  for(const [a,d,w,h,style] of [
   [-.42,320,21,47,3],[-.34,295,18,65,2],[-.26,337,29,39,1],[-.18,288,18,50,0],[-.11,305,16,30,3],
   [.17,314,17,36,1],[.25,290,21,50,3],[.315,343,16,74,0],[.38,285,23,39,1],[.46,321,25,84,2],
   [.534,294,16,59,0],[.62,312,21,44,3],[.71,340,19,53,2],[.83,290,27,32,1]
  ])tower(a,d,w,h,style)
  for(let i=0;i<80;i++)tower(i*PI/40,205+r()*52,14+r()*18,8+r()*15,1+i%3)
  const city=mergeGeometries(blocks)
  city.setAttribute('color',new T.Float32BufferAttribute(tint,3))
  // Reflect the same sky in the dark panes. Warm, lit windows keep
  // their interior colour. The blocks have already been merged in world space.
  const glazing=new T.MeshBasicMaterial({map:facade,vertexColors:true})
  glazing.onBeforeCompile=sh=>{
   sh.uniforms.citySky={value:sky}
   sh.uniforms.cityLookup={value:skyLookup}
   sh.vertexShader='varying vec3 facadeRay;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    facadeRay=reflect(normalize(position-cameraPosition),normal);
   `)
   sh.fragmentShader='uniform sampler2D citySky;uniform mat3 cityLookup;varying vec3 facadeRay;\n'+sh.fragmentShader
    .replace('#include <map_fragment>',`
     #include <map_fragment>
     float glass=1.-smoothstep(.0,.13,diffuseColor.r-diffuseColor.b);
     vec3 ray=normalize(facadeRay);
     ray.y=max(.015,ray.y);
     vec3 reflection=texture2D(citySky,equirectUv(cityLookup*ray)).rgb;
     diffuseColor.rgb+=glass*reflection*vec3(.039,.061,.084)*smoothstep(.015,.26,ray.y);
    `)
  }
  add(city,glazing,false)
  add(mergeGeometries(trim),new T.MeshBasicMaterial({color:0x393744}),false)
  add(mergeGeometries(beacons),new T.MeshBasicMaterial({color:new T.Color(4,.05,.01)}),false)
 }
}

// Inland Southern California streets beyond the rideable bounds. Two
// instanced box batches for the architecture; no additional shadow pass.
function neighbourhood(){
 let seed=3957
 const rnd=()=>(seed=seed*16807%2147483647)/2147483647
 const masonry=[],windows=[],o=new T.Object3D()
 const metal=0x34363a,frame=0xada99d
 function apartments(x,z,y,turn,bays,levels,stucco,roof){
  const pitch=3.36,w=bays*pitch,h=levels*3.06,depth=10.4
  function part(u,v,d,sx,sy,sz,col,tilt=0,group=masonry,finish=0){
   o.position.set(x+u*cos(turn)+d*sin(turn),y+v,z-u*sin(turn)+d*cos(turn))
   o.rotation.set(tilt,turn,0,'YXZ')
   o.scale.set(sx,sy,sz)
   o.updateMatrix()
   group.push([o.matrix.clone(),new T.Color(col),finish])
  }
  part(0,(h-5)*.5,-depth*.5,w,h+5,depth,stucco,0,masonry,1)
  for(let f=1;f<levels;f++){
   part(0,3.06*f-.11,.048,w,.105,.15,0x948574)
   part(0,3.06*f,.056,w,.105,.18,stucco)
  }
  part(0,.27,.09,w,.54,.2,0x897e70)
  for(const side of [-1,1]){
   part(side*(w*.5-.19),h*.5,.1,.38,h,.32,0xc0ad98)
   part(side*(w*.5-.48),h*.5,.16,.085,h,.13,0x67594b)
   const pipe=side*(w*.5-.35)
   part(pipe,h*.5,.315,.095,h,.097,0x857867)
   for(let f=0;f<levels;f++)part(pipe,.74+3.06*f,.32,.128,.045,.122,metal)
   for(let j=0;j<levels;j++)for(const dz of [-2.7,-7.3]){
    part(side*(w*.5+.053),j*3.06+1.62,dz,.12,1.48,1.39,frame)
    part(side*(w*.5+.12),j*3.06+1.62,dz,.03,1.37,1.29,0x3b4146,0,windows)
   }
  }
  part(0,h-.19,.06,w+.1,.33,.13,0x645546)
  part(0,h,-depth*.5,w+.94,.23,depth+.86,0x47372d)
  if(roof){
   for(const side of [-1,1]){
    part(0,h+.81,-depth*.5+side*2.85,w+1.04,.21,5.94,roof,side*.244,masonry,2)
    part(0,h+.14,-depth*.5+side*5.69,w+1.14,.18,.18,0x633626)
   }
   part(0,h+1.53,-depth*.5,w+1.05,.23,.31,0x864533)
  }else{
   part(0,h+.16,-depth*.5,w+.22,.28,depth+.17,frame)
   part(-w*.26,h+.79,-4,2.1,1.3,1.9,0x86847c)
   for(let j=0;j<5;j++)part(-w*.26,h+.5+j*.16,-3.04,1.9,.08,.08,metal)
  }
  const flue=w*(rnd()-.5)*.73
  part(flue,h+.98,-3,.68,2.32,.81,stucco)
  part(flue,h+2.17,-3,.87,.13,.98,metal)
  const offset=rnd()>.5?0:1
  for(let i=0;i<bays;i++){
   const u=pitch*(i+.5-bays*.5),balcony=(i+offset)%3===1
   if(balcony)for(const edge of [-1,1])part(u+edge*1.41,h*.5,.71,.13,h,1.45,stucco)
   for(let j=0;j<levels;j++){
    const floor=j*3.06,sy=balcony?2.16:1.43,v=floor+2.38-sy*.5
    part(u,v,.045,2.26,sy+.17,.115,0x514d47)
    part(u,v,.135,2.13,sy,.076,frame)
    const pane=[0x5a707e,0x737b77,0x8e8d7f,0x334651][Math.floor(rnd()*4)]
    part(u,v,.178,2.03,sy-.11,.023,pane,0,windows)
    const blind=.08+(.04+rnd()**2*.67)*sy
    part(u,v+sy*.5-blind*.5,.196,2.01,blind,.02,rnd()<.6?0xafa692:0x7b7e76,0,masonry,3)
    part(u,v+sy*.5-blind,.21,2.02,.024,.032,0x534e49)
    part(u,v+sy*.5+.09,.145,2.34,.096,.32,frame)
    for(const side of [-1,1])part(u+side*1.092,v,.117,.086,sy,.27,frame)
    part(u,v,.214,.062,sy,.057,frame)
    part(u,v-sy*.5,.146,2.28,.105,.32,frame)
    if(!balcony)continue
    part(u,floor+.06,.74,2.96,.21,1.51,0xb6ab94)
    part(u,floor+1.08,1.41,2.84,.069,.056,metal)
    part(u,floor+.24,1.41,2.84,.05,.05,metal)
    for(let k=-5;k<=5;k++)part(u+k*.246,floor+.65,1.41,.039,.86,.036,metal)
    if(rnd()<.6){
     part(u+.8,floor+.41,.98,.44,.53,.42,0x78442f)
     part(u+.8,floor+.68,.98,.51,.08,.49,0x985e42)
     for(let k=0;k<8;k++){
      const a=k*2.4+i
      part(u+.8+.145*cos(a),floor+.82+.085*sin(3*a),.98+.13*sin(a),.052,.37,.075,k%2?0x57623e:0x495b2e,.6*sin(a))
     }
    }
   }
  }
 }
 // The front projects at most 1.55 m from each facade.
 apartments(-45,-31,H,PI/2,5,3,0xc0ad95,0x984f35)
 apartments(-47,-11,H,PI/2,5,2,0xd7c9ae,0xad6241)
 apartments(-44,7,H,PI/2,4,3,0xbcb8aa,0)
 apartments(-49,26,H,PI/2,6,2,0xcbb89d,0x904634)
 apartments(-30,-50,H,0,5,3,0xbab5a5,0)
 apartments(-8,-49,H,0,6,2,0xe1ccad,0x95553b)
 apartments(13,-52,3,0,5,3,0xcebba6,0x994528)
 apartments(36,-48,0,0,6,2,0xc9c1b6,0)
 apartments(57,-52,0,0,5,3,0xd7ba93,0x925034)
 function draw(parts,mat){
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,parts.length)
  const finish=new Float32Array(parts.length)
  parts.forEach(([matrix,c,f],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,c);finish[i]=f})
  mesh.geometry.setAttribute('finish',new T.InstancedBufferAttribute(finish,1))
  mesh.computeBoundingSphere()
  scene.add(mesh)
 }
 const plaster=new T.MeshLambertMaterial({color:0xe6e1d9})
 plaster.onBeforeCompile=sh=>{
  sh.uniforms.stone={value:cement.map}
  sh.vertexShader='attribute float finish; varying vec4 panel; varying vec2 extent;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
   vec3 local=position*size;
   panel=vec4(local,finish);
   extent=vec2(size.y*.5-local.y,local.y+size.y*.5-5.);
  `)
  sh.fragmentShader='uniform sampler2D stone; varying vec4 panel; varying vec2 extent;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 wallUV=vec2(panel.x+panel.z,panel.y);
   float grain=texture2D(stone,wallUV*.36).g;
   float courses=panel.y*24.;
   float bands=1.-smoothstep(.15,.83,fwidth(courses));
   if(abs(panel.w-1.)<.25){
    float wash=texture2D(stone,wallUV*vec2(.21,.042)).g;
    float eave=exp(-max(0.,extent.x)*1.84);
    float soil=exp(-max(0.,extent.y)*2.)*(.76+wash);
    float sill=mod(extent.y,3.06);
    float recess=exp(-abs(sill-2.44)*8.)*.26+exp(-abs(sill-.84)*11.)*.13;
    diffuseColor.rgb*=clamp(.72+.5*grain+.5*wash,.72,1.15)*(1.-.48*eave)*(1.-.43*soil)*(1.-recess);
   }else if(abs(panel.w-2.)<.25){
    vec2 tile=panel.xz*vec2(4.4,2.84);
    vec2 fade=1.-smoothstep(vec2(.18),vec2(.85),fwidth(tile));
    diffuseColor.rgb*=(.86+.15*cos(6.283*tile.x)*fade.x)*(.93+.14*(fract(tile.y)-.5)*fade.y);
   }else if(panel.w>2.75){
    diffuseColor.rgb*=.79+.2*bands*sin(courses*6.283);
   }
  `)
 }
 const glass=lightFrom(new T.MeshStandardMaterial({metalness:.06,roughness:.085}),streetLight,1.15)
 // Project the eye ray through each pane onto a shallow virtual room.
 glass.onBeforeCompile=sh=>{
  sh.vertexShader='varying vec3 roomRay; varying vec2 paneUV; varying float roomSeed;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec3 eye=(instanceMatrix*vec4(position,1.)).xyz-cameraPosition;
   vec3 axis=normalize(abs(normal.x)>.5?instanceMatrix[2].xyz:instanceMatrix[0].xyz);
   roomRay=vec3(dot(eye,axis),eye.y,abs(dot(eye,normalize(cross(axis,vec3(0.,1.,0.))))));
   if(abs(normal.x)>.5)roomRay.x*=-sign(normal.x);
   paneUV=uv;
   roomSeed=fract(sin(dot(instanceMatrix[3].xyz,vec3(17.7,21.5,8.2)))*1437.55);
  `)
  sh.fragmentShader='varying vec3 roomRay; varying vec2 paneUV; varying float roomSeed;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 origin=(paneUV-.5)*vec2(2.,1.5);
   vec2 slope=roomRay.xy/max(.03,roomRay.z);
   vec2 bound=(vec2(1.64,1.32)-sign(slope)*origin)/max(abs(slope),vec2(.0001));
   float depth=min(2.7,min(bound.x,bound.y));
   vec2 hit=origin+slope*depth;
   float light=step(.79,roomSeed);
   float drape=smoothstep(.72,.8,abs(origin.x+.14*slope.x)+.31*roomSeed);
   float pleat=.68+.18*sin(48.*(origin.x+.14*slope.x));
   vec3 inside=mix(vec3(.23,.27,.31),vec3(.62,.42,.25),light);
   inside*=mix(.48,1.,smoothstep(-1.28,.6,hit.y))*(depth<2.7?.65:1.);
   if(hit.y<-.53&&abs(hit.x-.36)<.83)inside*=.34;
   diffuseColor.rgb*=mix(inside,vec3(.75,.68,.59)*pleat,drape);
  `)
  if(streetLight){
   sh.uniforms.streetView={value:streetLight}
   sh.fragmentShader='uniform sampler2D streetView;\n'+sh.fragmentShader.replace('#include <aomap_fragment>',`
    #include <aomap_fragment>
    vec3 incoming=-normalize(vViewPosition);
    vec3 reflected=normalize(reflect(incoming,normal)*mat3(viewMatrix));
    vec3 street=texture2D(streetView,equirectUv(reflected)).rgb;
    float edgeLight=pow(1.-clamp(-dot(incoming,normal),0.,1.),5.);
    reflectedLight.indirectSpecular+=min(street,vec3(1.5))*(.21+.48*edgeLight)*vec3(.74,.89,1.);
   `)
  }
 }
 draw(masonry,plaster)
 draw(windows,glass)
}
neighbourhood()

// ---------------------------------------------------------------- static batching
// The spot is built from thousands of small meshes (fence bars, posts, plates, steps).
// Everything static is merged per material once, in world space. The rail's top tube stays
// as it is: its wear shader works in each segment's local coordinates.
{
 scene.updateMatrixWorld(true)
 const groups=new Map()
 scene.traverse(m=>{
  const a=m.geometry?.attributes
  if(!m.isMesh||m.isInstancedMesh||m.material===railSteel||!a.uv||!a.normal||a.color)return
  const key=m.material.uuid+m.castShadow+m.receiveShadow
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(m)
 })
 for(const list of groups.values()){
  if(list.length<2)continue
  const geo=mergeGeometries(list.map(m=>(m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()).applyMatrix4(m.matrixWorld)))
  const mesh=new T.Mesh(geo,list[0].material)
  mesh.castShadow=list[0].castShadow;mesh.receiveShadow=list[0].receiveShadow
  for(const m of list){m.removeFromParent();m.geometry.dispose()}
  scene.add(mesh)
 }
}

// A small flock crosses the valley in wide turns, alternating flaps and glides.
// The body and the two articulated wings share one dynamic vertex buffer.
function makeFlock(){
 const count=9,vertices=new T.BufferAttribute(new Float32Array(count*8*9),3)
 vertices.setUsage(T.DynamicDrawUsage)
 const geo=new T.BufferGeometry().setAttribute('position',vertices)
 const mesh=add(geo,new T.MeshBasicMaterial({color:0x202236,side:T.DoubleSide}),false)
 mesh.frustumCulled=false
 return t=>{
  let at=0
  for(let i=0;i<count;i++){
   const a=t*.105+i*.045-.21
   const x=28+45*cos(a)+sin(i*54)*5,z=16+66*sin(a)+cos(i*33)*2.5
   const y=24+sin(i*73)*2.3+2*sin(a*3+i*.3),dx=-sin(a),dz=cos(a)
   const beat=sin(t*12+i*4)*smooth(sin(t*1.7+i),-.6,.45)
   for(const side of [-1,1]){
    const p=(u,v,h)=>vertices.setXYZ(at++,x+dx*u-dz*v*side,y+h,z+dz*u+dx*v*side)
    p(.36,0,0);p(-.34,0,0);p(-.17,.105,0)
    const elbow=.17+.26*beat,tip=.12+.51*beat
    p(.18,0,0);p(-.17,0,0);p(.1,.42,elbow)
    p(.1,.42,elbow);p(-.17,0,0);p(-.16,.45,elbow)
    p(.1,.42,elbow);p(-.16,.45,elbow);p(-.21,.86,tip)
   }
  }
  vertices.needsUpdate=true
 }
}
// Preserve the finish and window shaders, including spatially varying rail wear.
if(available){
 const receivers=new Set()
 scene.traverse(({material:m})=>{
  if(m?.isMeshStandardMaterial&&!m.transparent&&(m.metalness>=.45||m.roughness<.1))receivers.add(m)
 })
 for(const m of receivers){
  const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>key+'-ssr'
  m.onBeforeCompile=function(shader,r){
   compile.call(this,shader,r)
   shader.uniforms.liveReflection=ssrEnabled
   if(m!==railSteel)shader.fragmentShader='uniform bool liveReflection;\n'+shader.fragmentShader
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    #include <opaque_fragment>
    if(liveReflection)gl_FragColor.a=-roughnessFactor;
   `)
  }
 }
}
// Smooth cutout edges over MSAA samples as thin leaves cross pixel centres.
if(hdrOK&&qualityLevel.samples&&renderer.capabilities.maxSamples>1){
 scene.traverse(m=>{
  if(m.isMesh&&m.layers.isEnabled(0)&&m.material?.alphaTest>0)m.material.alphaToCoverage=true
 })
}
const updateFlock=makeFlock()
if(qualityLevel.samples)motes(scene,sunDir,windTime)
const dust=qualityLevel.ao?landingDust(scene,windTime):null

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
message.remove()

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
let compare=params.has('cmp'),camMode=Number(params.get('cam')||0),slow=false,demo=null,paused=false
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
  driveExitFrom:null,falling:false,run:null,switchT:null,switchFrom:null,queued:null,exitTopsoul:false,spinName:'',spinOmega:0,landT:9})
 S.follow=S.heading
 if(s.test){S.speed=3.2;launch(0)}
 demo=null
 camInit=true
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
  S.exitTopsoul=GR.isTopsoul(S.G)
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
// A run starts on the first rail lock and is banked only by a clean landing on the ground.
// Points: 10 per metre of rail + 25 per kink passed, times the multiplier
// (180 → +0.5, 360 → +1, every new grind switched to on the rail → +0.5).
const KINK_S=[0,LA,B0,LB]
let best=Number(localStorage.getItem('dallas-best')||0)
const runPoints=r=>Math.round((10*r.dist+25*r.kinks)*r.mult)
function scoreLock(){
 const spin=abs(S.rotation)/PI*.5
 if(!S.run)S.run={dist:0,kinks:0,mult:1,tricks:new Set()}
 S.run.mult+=spin
 if(abs(S.rotation)===2*PI&&S.spinName.includes('Inspin')&&GR.isTopsoul(S.G))S.run.inspinTopsoul=true
 scoreTrick()
}
function scoreTrick(){
 const name=trickName()
 if(S.run.tricks.size&&!S.run.tricks.has(name))S.run.mult+=.5
 S.run.tricks.add(name)
}
function scoreGrind(s0,s1){
 S.run.dist+=abs(s1-s0)*railStretch(S.rail,s1)
 for(const k of KINK_S)if((s0-k)*(s1-k)<0)S.run.kinks++
}
function bankRun(){
 const pts=runPoints(S.run),fresh=checkGoals(S.run)
 S.run=null
 // the demo shows its points but never sets the player's record
 const record=!demo&&pts>best
 if(record){best=pts;localStorage.setItem('dallas-best',best)}
 showBanner('+'+pts+(record?' · Új rekord!':'')+fresh)
}
// Goals: checked on every banked run, remembered between visits.
const goals=[
 {id:'kinks',text:'Három kink egy grindben',done:r=>r.kinks>=3},
 {id:'inspin',text:'360 Inspin Topsoul',done:r=>r.inspinTopsoul},
 {id:'switch',text:'Grind-váltás a korláton',done:r=>r.tricks.size>=2},
 {id:'1000',text:'1000 pont egy menetben',done:r=>runPoints(r)>=1000}
]
const goalsDone=new Set(JSON.parse(localStorage.getItem('dallas-goals')||'[]'))
function checkGoals(r){
 if(demo)return ''
 const fresh=goals.filter(g=>!goalsDone.has(g.id)&&g.done(r))
 for(const g of fresh)goalsDone.add(g.id)
 if(fresh.length)localStorage.setItem('dallas-goals',JSON.stringify([...goalsDone]))
 return fresh.map(g=>' · ✓ '+g.text).join('')
}
const banner={text:'',t:0}
function showBanner(text){banner.text=text;banner.t=2.4}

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
 if(fly.active){fly.active=false;fly.clear();releaseFlyMouse();camInit=true}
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
 if(e.code==='KeyT'){version=version==='video'?'orig':'video';camInit=true;return}
 if(e.code==='KeyC'){compare=!compare;camInit=true;return}
 if(e.code==='KeyK'){if(!fly.active){camMode=(camMode+1)%6;camInit=true}return}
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
// Original = game.js pose for every trick. Video = the clip-based Topsoul.
function poseFor(ver,i){
 const side=i?-1:1,st=rollingStance(i)
 const backwards=S.mode==='grind'?S.fakie:S.takeoffFakie
 // The rider is already turned around in fakie: the stance is the forward one (dir 1).
 const dir=1
 const ctx={backwards,approach:S.approach,heading:S.heading}
 const video=ver==='video'&&GR.isTopsoul(S.G)
 const plate=S.G.plateSide
 if(S.mode==='grind'){
  let p=video?TS.videoGrind(side,plate,dir,S.grindT):GR.grindPose(S.G,side,ctx)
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
   // the trick shape opens over the last ~160° of the spin (or the last 60 % of the flight)
   const form=S.rotation
    ?T.MathUtils.clamp((TS.spinProgress((S.flight-S.startSpin)/max(.05,S.target.t-S.startSpin))-.55)/.45,0,1)
    :T.MathUtils.clamp((u-.4)/.6,0,1)
   return TS.videoAir(side,plate,dir,u,st,form)
  }
  // game.js: blend = smoothstep(flight, contactTime*.4, contactTime)
  return mixPose(st,GR.grindPose(S.G,side,ctx),smooth(S.flight,S.target.t*.4,S.target.t))
 }
 if(S.exitT>=0&&S.exitFrom){
  const from=(ver==='orig'?S.exitFrom:S.exitFromB)[i]
  if(ver==='video'&&S.exitTopsoul){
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
let camInit=true
// Camera feedback, driven by the real frame delta so it stays live in slow motion.
const feel={trauma:0,fov:0,time:0}
const addTrauma=a=>{feel.trauma=min(1,feel.trauma+a)}
function noise(t,seed){const x=sin(t*12.9898+seed*78.233)*43758.5453;return (x-Math.floor(x))*2-1}
function updateFeel(dt){
 feel.time+=dt
 feel.trauma=max(0,feel.trauma-1.4*dt)
 feel.fov*=Math.exp(-dt/.2)
}
const camState={A:{pos:new T.Vector3(),look:new T.Vector3()},B:{pos:new T.Vector3(),look:new T.Vector3()}}
const camNames=['Követő','Lentről (videó 1. snitt)','Korlát mellől (videó 3. snitt)','Fentről (videó 4. snitt)','Áttekintés','Közeli · korcsolyák']
camNames[6]='Felülnézet'
camNames[7]='Korcsolya'
function aimCamera(cam,ver,dt){
 updateRailContact(ver==='orig'?feetA:feetB)
 const st=camState[ver==='orig'?'A':'B']
 const p=new T.Vector3(S.x,S.y,S.z)
 const onRail=S.mode==='grind'
 const squat=S.charge+(S.pivot?.2:.8)*sin(PI*min(1,(.95-S.impact)/.31))
 // The clip's rider sits in a deep squat on the rail; the original stands taller.
 const crouch=onRail?(ver==='orig'?.04:TS.video.squat*(smooth(S.grindT,0,.2)+.3*sin(PI*min(1,S.grindT/.45)))):0
 const tuck=S.mode==='air'?(S.pivot?.2:1)*sin(PI*min(1,S.flight/max(.2,S.duration))):0
 let pos,look
 if(camMode===0){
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
 }else if(camMode===1){
  pos=new T.Vector3(SB+4.6,1.45,3.2)
  look=p.clone().add(new T.Vector3(0,.5-crouch,0))
 }else if(camMode===2||camMode===5){
  // beside the rail, on the outside: along = path direction, out = away from the stairs
  const [ps,pn]=toPath(S.x,S.z),f=phi(ps),side=pn>=0?1:-1
  const ax=cos(f),az=sin(f),ox=-sin(f)*side,oz=cos(f)*side
  if(camMode===2){
   pos=new T.Vector3(S.x-1.3*ax+2.3*ox,S.y+.45-crouch*.5,S.z-1.3*az+2.3*oz)
   look=p.clone().add(new T.Vector3(.35*ax,.38-crouch,.35*az))
  }else{
   const g=cos(S.heading-f)>=0?1:-1
   pos=new T.Vector3(S.x+.3*g*ax+1.05*ox,S.y+.22,S.z+.3*g*az+1.05*oz)
   look=new T.Vector3(S.x,S.y+.05,S.z)
  }
 }else if(camMode===7){
  // Optional skate detail view for judging the materials in the level lighting.
  const foot=(ver==='orig'?feetA:feetB)[0]
  look=foot.getWorldPosition(new T.Vector3())
  look.y+=.15
  const distance=.635*max(1,1.14/cam.aspect)
  pos=look.clone().add(new T.Vector3(.095*cos(S.heading)-distance*sin(S.heading),.045,.095*sin(S.heading)+distance*cos(S.heading)))
 }else if(camMode===4){
  const [ox,oz]=toWorld(SB*.5,20),[lx,lz]=toWorld(SB*.45,0)
  pos=new T.Vector3(ox,15,oz)
  look=new T.Vector3(lx,2.6,lz)
 }else{
  const [,pn]=toPath(S.x,S.z),[cx,cz]=toWorld(3.2,pn>=0?3.1:-3.1)
  pos=new T.Vector3(cx,H+1.6,cz)
  look=p.clone().add(new T.Vector3(0,.4-crouch,0))
 }
 if(camMode===6){
  // verification only (?cam=6): top-down, north up like the satellite image.
  // World axes are the real ones rotated by 21.5° (bottom flight runs along +X here).
  const close=params.has('park'),r=-parkAngle
  const [cx,cz]=close?parkPoint(629.5,374.5).toArray():toWorld(SB*.5,0)
  const height=close?max(749,1259/cam.aspect)/(2*parkScale*Math.tan(T.MathUtils.degToRad(cam.fov/2))):90
  cam.up.set(sin(r)*1,0,-cos(r))
  cam.position.set(cx,height,cz);cam.lookAt(cx,0,cz);cam.up.set(0,1,0)
  return
 }
 const k=camInit?1:1-Math.exp(-(camMode===0?9:14)*dt)
 st.pos.lerp(pos,k);st.look.lerp(look,k)
 cam.position.copy(st.pos)
 cam.lookAt(st.look)
 if(camMode===0){
  cam.rotateZ(-.04*S.turn*S.speed/9)
  // trauma² shake (game-feel reference), deterministic noise from accumulated time
  const shake=.36*feel.trauma*feel.trauma,f=feel.time*32
  cam.position.x+=.06*shake*noise(f,1);cam.position.y+=.06*shake*noise(f,2)
  cam.rotateZ(.035*shake*noise(f,3))
 }
 const fov=camMode===7?32:52+(camMode===0?feel.fov+3.4*smooth(S.speed,1,10):0)
 if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix()}
}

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
 windTime.value=until;camInit=true;paused=true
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
 camInit=true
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
const tests=[
 ['Alap (minden bekapcsolva)',()=>{},()=>{}],
 ['Nap-árnyék frissítése nélkül',()=>{sun.shadow.autoUpdate=false},()=>{sun.shadow.autoUpdate=true}],
 ['Utómunka nélkül (AO, bloom, színhangolás)',()=>{postMode='none'},()=>{postMode='full'}],
 ['Bloom és színhangolás nélkül (csak AO)',()=>{postMode='ao'},()=>{postMode='full'}],
 ['Fűcsomók nélkül',()=>{for(const m of tuftMeshes)m.visible=false},()=>{for(const m of tuftMeshes)m.visible=true}],
 ['Lomb nélkül',()=>{foliageMesh.visible=false},()=>{foliageMesh.visible=true}],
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
if(profile){if(!params.has('cam'))camMode=1;document.body.classList.add('clean')}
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
 if(dust)dust(S,S.impact>.84&&!S.pivot?surf(S.x,S.z).kind:null)
 if(compare||version==="orig")placeRider(riderA,feetA,contactsA,'orig')
 if(compare||version==="video")placeRider(riderB,feetB,contactsB,'video')
 if(skateMapSize)followShadow(S.x,S.y,S.z)
 const w=canvasSize.x,h=canvasSize.y
 document.body.classList.toggle('moving',!paused&&(S.speed>1||S.mode==='air'||S.mode==='grind'))
 document.body.classList.toggle('free-camera',fly.active)
 if(gpuTimer)gpuTimer.start()
 if(compare){
  for(const m of tuftMeshes)m.visible=true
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
  riderA.visible=version==='orig';riderB.visible=!riderA.visible
  if(!profile)for(const m of tuftMeshes)m.visible=m.boundingSphere.distanceToPoint(camA.position)<qualityLevel.range
  renderer.setViewport(0,0,w,h)
  renderer.autoClear=true;renderPost();renderer.autoClear=false
 }
 const gpuMs=gpuTimer?gpuTimer.end():0
 if(params.has('still')&&params.has('t'))renderer.setAnimationLoop(null)
 camInit=false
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
 scoreBest.textContent=best?'REKORD '+best:''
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
 const cameraText=fly.active?'Szabad kamera · '+fly.speed.toFixed(1)+' m/s'+(document.pointerLockElement===flyCanvas?'':' · Kattintás / jobb egérgomb: körbenézés'):'Kamera: '+camNames[camMode]+' · F8 szabad kamera'
 document.querySelector('#cam').textContent=cameraText+statText+(slow?' · lassítás 0.3×':'')+(paused?' · szünet':fly.active?' · szimuláció fut':'')+(demo?' · demó':'')
})
