// @ts-check
import * as T from 'three'
import {glsl} from './daytime.js'
import {toWorld,hillY,stairY,onPath,walkOutline,walkJoints,H,RUN,NA,NB,B0,LA,LB,RE,STAIR_HALF,WALL_OUT} from './path.js'

const {PI,abs,atan2,floor,hypot}=Math

/**
 * Loose gravel, twigs and weeds: along the kerbs, in the joints of the slabs, in the corners of
 * the steps and at the foot of the walls. Only decoration, the skates roll over it unhindered.
 * It has its own random series, so it does not move the rest of the scenery.
 * @param {object} o
 * @param {(along:number,across:number)=>[number,number]} o.roadPoint
 * @param {Awaited<ReturnType<typeof import('./models.js').loadPack>>} o.debrisPack
 * @param {{x:number,y:number,z:number,size:number}[]} o.breaks  where pieces broke off the concrete edges
 * @param {ReturnType<typeof import('./lod.js').createLod>} o.lod
 * @param {{value:number}} o.windTime
 * @param {T.Vector3} o.sunDir
 * @param {{through:number[]}} o.day
 */
export function createDebris({roadPoint,breaks,debrisPack,lod,windTime,sunDir,day}){
 const {models,materials}=debrisPack
 let state=9173
 const r=()=>(state=state*16807%2147483647)/2147483647
 const up=new T.Vector3(0,1,0)
 const GRAVEL=[2.6,9,34],PLANT=[4,11,45],GRASS=[5,13,45]
 /** @param {string} kind @param {number} count @param {number} x @param {number} y @param {number} z @param {number} yaw @param {number} size @param {number[]} limits */
 function put(kind,count,x,y,z,yaw,size,limits){
  const dry=r(),light=.8+.35*r()
  const color=limits===GRAVEL?new T.Color(light*.56,light*.54,light*.5):new T.Color((.85+.55*dry)*light,light,(.95-.3*dry)*light)
  lod.place(models[kind+floor(r()*count)],new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromAxisAngle(up,yaw),new T.Vector3(size,size,size)),{limits,color})
 }
 /** @param {number} x @param {number} y @param {number} z */
 const gravel=(x,y,z,size=.7+.5*r())=>put('gravel',4,x,y,z,r()*2*PI,size,GRAVEL)
 // A drift lies against an edge and spreads towards (dx,dz); a seam runs along (dx,dz).
 /** @param {number} x @param {number} y @param {number} z @param {number} dx @param {number} dz */
 const drift=(x,y,z,dx,dz,size=.75+.5*r())=>put('drift',3,x,y,z,atan2(dx,dz),size,GRAVEL)
 /** @param {number} x @param {number} y @param {number} z @param {number} dx @param {number} dz */
 const seam=(x,y,z,dx,dz,size=.65+.5*r())=>put('seam',3,x,y,z,atan2(-dz,dx)+(r()<.5?PI:0),size,GRASS)
 /** @param {number} x @param {number} y @param {number} z */
 function clump(x,y,z,size=1){
  for(let i=1+floor(r()*3);i--;)weed(x+(r()-.5)*.34*size,y,z+(r()-.5)*.34*size,size)
 }
 /** @param {number} x @param {number} y @param {number} z */
 function weed(x,y,z,size=1){
  const pick=r(),yaw=r()*2*PI,s=size*(.85+.7*r())
  if(pick<.42)put('tuft',3,x,y,z,yaw,s*1.25,GRASS)
  else if(pick<.68)put('dandelion',5,x,y,z,yaw,s,PLANT)
  else if(pick<.86)put('dock',5,x,y,z,yaw,s,PLANT)
  else put('sorrel',2,x,y,z,yaw,s,PLANT)
 }

 // ---- Dallas St. The line of the stairs (|a| < 2.4) is swept clean by the skaters.
 const across=(()=>{const [x0,z0]=roadPoint(0,0),[x1,z1]=roadPoint(0,1);return [x1-x0,z1-z0]})()
 const along=(()=>{const [x0,z0]=roadPoint(0,0),[x1,z1]=roadPoint(1,0);return [x1-x0,z1-z0]})()
 const swept=(/** @type {number} */a)=>abs(a)<2.4
 const grate=(/** @type {number} */a)=>[-32.2,-11.3,6.1,28.5].some(g=>a>g-.6&&a<g+1.3)
 for(const [b,side] of [[2.77,1],[11.48,-1]])for(let a=-43;a<43;a+=.95){
  const keep=r()<(side>0?.6:.42),at=a+r()*.6,[x,z]=roadPoint(at,b)
  if(!keep||grate(at)||side>0&&swept(at)&&r()<.7)continue
  drift(x,H-.004,z,across[0]*side,across[1]*side)
 }
 for(let a=-44;a<45;a+=2.2)for(const [b0,b1] of [[.15,2.5],[11.6,14.1]]){
  if(b0<1&&swept(a)||r()<.5)continue
  for(let i=1+floor(r()*2);i--;){
   const [x,z]=roadPoint(a+.006,b0+(b1-b0)*r())
   seam(x,H,z,across[0],across[1])
  }
 }
 for(let a=-43;a<43;a+=.8){
  // The joint between the slabs and the kerb, then the two outer edges of the pavements.
  for(const [b,chance] of [[2.6,.34],[2.755,.2],[11.5,.3]])if(r()<chance&&!swept(a)){
   const [x,z]=roadPoint(a+r()*.6,b)
   r()<.72?seam(x,H,z,along[0],along[1]):weed(x,H-.004,z,.75)
  }
  for(const b of [.04,14.16])if(r()<.7&&!(b<1&&swept(a))){
   const [x,z]=roadPoint(a+r()*.7,b)
   r()<.35?gravel(x,H,z,.6+.4*r()):clump(x,H-.01,z)
  }
 }

 // ---- The stairs: grit in the back corners of the treads, a few weeds where the wall meets them.
 for(let i=0;i<NA+NB-1;i++)for(const side of [-1,1]){
  const s=(i<NA?i*RUN:B0+(i-NA)*RUN)+.03
  if(r()<.55){const [x,z]=toWorld(s+.11,side*(STAIR_HALF-.1));gravel(x,stairY(s+.1),z,.3+.16*r())}
  if(r()<.24){const [x,z]=toWorld(s+.01,side*(STAIR_HALF-.015));weed(x,stairY(s+.1)-.004,z,.6)}
 }
 for(const side of [-1,1])for(let s=LA+.5;s<B0-.2;s+=.7){
  const [x,z]=toWorld(s,side*STAIR_HALF),[ix,iz]=toWorld(s,0),d=hypot(ix-x,iz-z)
  if(r()<.7)drift(x,stairY(s),z,(ix-x)/d,(iz-z)/d,.6+.3*r())
  if(r()<.25)weed(x+(ix-x)/d*.02,stairY(s)-.004,z+(iz-z)/d*.02,.55)
 }
 // Pieces that broke off the edges, in the pale grey of the concrete.
 for(const {x,y,z,size} of breaks)for(let i=1+floor(r()*3);i--;){
  const s=size*(.45+.6*r()),light=.75+.3*r()
  lod.place(models['stone'+floor(r()*5)],new T.Matrix4().compose(new T.Vector3(x+(r()-.5)*.16,y-.1*s,z+(r()-.5)*.16),new T.Quaternion().setFromAxisAngle(up,r()*2*PI),new T.Vector3(s,s,s)),{limits:[3,8,20],color:new T.Color(light,light*.97,light*.92)})
 }
 // The foot of the walls in the grass.
 for(const side of [-1,1])for(let s=.3;s<LB;s+=.42)if(r()<.55)for(let i=1+floor(r()*3);i--;){
  // On the slope every plant needs its own height.
  const [x,z]=toWorld(s+(r()-.5)*.4,side*(WALL_OUT+.05+.12*r()))
  if(!onPath(x,z))weed(x,hillY(x,z)-.015,z,1.2)
 }

 // ---- The park walks: weeds and grit along the edge, grass in the expansion joints.
 let rest=0
 walkOutline.forEach((a,i)=>{
  const b=walkOutline[(i+1)%walkOutline.length],dx=b.x-a.x,dz=b.y-a.y,length=hypot(dx,dz)
  if(length<1e-6)return
  let d=rest
  for(;d<length;d+=.6){
   const pick=r(),t=d/length,x=a.x+dx*t,z=a.y+dz*t,ux=dx/length,uz=dz/length
   if(x<RE+.4&&abs(z)<WALL_OUT+.2)continue
   const inside=onPath(x-uz*.05,z+ux*.05)?1:-1,nx=-uz*inside,nz=ux*inside
   if(pick<.2)drift(x+nx*.02,0,z+nz*.02,nx,nz,.6+.5*r())
   else if(pick<.55)clump(x-nx*.09,-.025,z-nz*.09,1.1)
   else if(pick<.72)seam(x,-.004,z,ux,uz)
  }
  rest=d-length
 })
 for(const [a,b] of walkJoints){
  const length=a.distanceTo(b),ux=(b.x-a.x)/length,uz=(b.y-a.y)/length
  for(let i=0;i<2;i++)if(r()<.6){
   // Mostly near the edges, where nobody walks.
   const f=.05+r()**1.7*.4,t=i?1-f:f
   seam(a.x+(b.x-a.x)*t,0,a.y+(b.y-a.y)*t,ux,uz)
  }
 }

 // ---- Twigs and single stones, under the trees more than in the open.
 for(let i=0;i<46;i++){
  const street=i<26,a=(r()-.5)*70,edge=walkOutline[floor(r()*walkOutline.length)]
  const [x,z]=street?roadPoint(a,r()<.5?.2+r()*2.2:11.7+r()*2.3):[edge.x+(r()-.5)*1.6,edge.y+(r()-.5)*1.6]
  if(street?swept(a):!onPath(x,z)||x<RE+1.5)continue
  i%2?put('twig',3,x,street?H:0,z,r()*2*PI,.22+.2*r(),PLANT):put('stone',5,x,(street?H:0)-.004,z,r()*2*PI,.03+.04*r(),PLANT)
 }

 // Matt leaves, lit mostly like the ground they grow from, with the sun shining through from behind.
 const weedLook=new T.MeshLambertMaterial({map:materials.weed.map,color:new T.Color(1.55,1.5,1.2),alphaTest:.4,side:T.DoubleSide})
 weedLook.onBeforeCompile=shader=>{
  shader.uniforms.windTime=windTime
  shader.uniforms.toSun={value:sunDir}
  shader.vertexShader='uniform float windTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec2 anchor=batchingMatrix[3].xz;
   transformed.xz+=position.y*position.y*.9*vec2(sin(windTime*1.7+dot(anchor,vec2(.9,.6))),cos(windTime*1.3+anchor.y));
  `)
  shader.fragmentShader='uniform vec3 toSun;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   // Thin blades lose coverage in the smaller mip levels.
   vec2 footprint=fwidth(vMapUv)*vec2(2048.,1024.);
   diffuseColor.a*=1.+.45*max(0.,log2(max(footprint.x,footprint.y)));
  `).replace('#include <normal_fragment_begin>',`
   #include <normal_fragment_begin>
   normal=normalize(mix(normal*faceDirection,mat3(viewMatrix)*vec3(0.,1.,0.),.65));
  `).replace('#include <opaque_fragment>',`
   float through=pow(max(0.,dot(-normalize(vViewPosition),mat3(viewMatrix)*toSun)),3.);
   outgoingLight+=diffuseColor.rgb*${glsl([1.4*day.through[0],1.05*day.through[1],.42*day.through[2]])}*through*.75;
   #include <opaque_fragment>
  `)
 }
 weedLook.customProgramCacheKey=()=>'groundWeeds'
 materials.weed.dispose()
 materials.weed=/** @type {any} */(weedLook)
}
