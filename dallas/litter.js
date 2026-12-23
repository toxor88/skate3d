// @ts-check
import * as T from 'three'
import {toWorld,stairY,RUN,NA,NB,B0,LA,H,STAIR_HALF} from './path.js'
import {series} from './wear.js'

const {PI,sin,cos,abs,floor,max}=Math
const SIZE=512
/** Pixel rectangles in the texture: [x, y, width, height]. */
const TILE={can:[0,0,256,128],butt:[256,0,64,128],cap:[320,0,64,64],metal:[384,0,128,128],paper:[0,128,256,256],flyer:[256,128,192,256],cup:[0,384,256,128]}

/** @param {CanvasRenderingContext2D} g @param {()=>number} r */
function drawLitter(g,r){
 const fill=(/** @type {number[]} */[x,y,w,h],/** @type {string} */c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
 const text=(/** @type {string} */t,/** @type {number} */x,/** @type {number} */y,/** @type {number} */size,/** @type {string} */c,style='900')=>{g.fillStyle=c;g.font=style+' '+size+'px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText(t,x,y)}
 fill([0,0,SIZE,SIZE],'#a9a79f')
 fill(TILE.can,'#b3261e');g.fillStyle='#efe9da';g.beginPath();g.moveTo(0,84);g.bezierCurveTo(70,30,170,130,256,64);g.lineTo(256,82);g.bezierCurveTo(170,148,70,50,0,102);g.fill()
 text('KINK',64,40,42,'#efe9da','italic 900');text('COLA',192,34,42,'#efe9da','italic 900')
 fill([0,0,256,7],'#c9cbca');fill([0,121,256,7],'#c9cbca')
 // Cigarette end from the ash (top) to the filter.
 fill(TILE.butt,'#dcd6c8');fill([256,0,64,20],'#2b2724');fill([256,20,64,9],'#8a7d6c');fill([256,62,64,66],'#b9793d')
 for(let i=0;i<50;i++)fill([256+r()*62,64+r()*62,2,2],'rgba(238,196,130,.6)')
 fill(TILE.cap,'#2a4f86');g.fillStyle='#e9e4d6';g.beginPath();g.arc(352,32,19,0,7);g.fill();text('98',352,33,22,'#2a4f86')
 fill(TILE.metal,'#b9bbbb');for(let i=0;i<60;i++)fill([384+r()*126,r()*126,1+r()*22,1],'rgba(90,92,94,.35)')
 fill(TILE.paper,'#d9d5c8');for(let y=146;y<376;y+=13)fill([14,y,90+r()*130,4],'rgba(70,72,86,.5)')
 fill(TILE.flyer,'#e8c84a');text('SESSION',352,168,38,'#1c1c1e');text('DALLAS KINK',352,208,25,'#1c1c1e');fill([276,228,152,64],'#1c1c1e');text('SAT 4 PM',352,261,30,'#e8c84a');text('BRING WAX',352,322,25,'#b3261e');text('NO SCOOTERS',352,354,20,'#1c1c1e')
 fill(TILE.cup,'#e6e1d4');fill([0,420,256,58],'#5d3b26');text('JOE & GO',68,450,30,'#e6e1d4');text('JOE & GO',198,450,30,'#e6e1d4')
 for(let i=0;i<500;i++)fill([r()*SIZE,r()*SIZE,1+r()*4,1+r()*4],`rgba(48,38,28,${.05+.2*r()})`)
}

/**
 * Small rubbish: cigarette ends, bottle caps, crumpled paper, flattened cans, cups and flyers.
 * Collected at the kerbs, around the bins and benches and in the corners of the steps.
 * @param {object} o
 * @param {(along:number,across:number)=>[number,number]} o.roadPoint
 * @param {(w:number,h:number,paint:(g:CanvasRenderingContext2D,w:number,h:number)=>void)=>T.Texture} o.canvasTexture
 * @param {(list:T.BufferGeometry[])=>T.BufferGeometry} o.mergeGeometries
 * @param {ReturnType<typeof import('./lod.js').createLod>} o.lod
 * @returns {{litter:T.Material}}
 */
export function createLitter({roadPoint,canvasTexture,mergeGeometries,lod}){
 const r=series(33911)
 /** Move 0..1 texture coordinates into a tile. @param {T.BufferGeometry} g @param {number[]} tile */
 function tiled(g,[x,y,w,h]){
  const uv=/** @type {T.BufferAttribute} */(g.attributes.uv)
  for(let i=0;i<uv.count;i++)uv.setXY(i,(x+1+uv.getX(i)*(w-2))/SIZE,1-(y+1+(1-uv.getY(i))*(h-2))/SIZE)
  return g
 }
 /** @param {T.BufferGeometry} g @param {(p:T.Vector3)=>void} bend */
 function shape(g,bend){
  const a=/** @type {T.BufferAttribute} */(g.attributes.position),p=new T.Vector3()
  for(let i=0;i<a.count;i++){bend(p.fromBufferAttribute(a,i));a.setXYZ(i,p.x,p.y,p.z)}
  g.computeVertexNormals()
  return g
 }
 /** Stand on the ground. @param {T.BufferGeometry} g */
 const grounded=g=>{g.computeBoundingBox();return g.translate(0,-/** @type {T.Box3} */(g.boundingBox).min.y,0)}
 /** @param {string} name @param {T.BufferGeometry[][]} levels @returns {import('./lod.js').Model} */
 const model=(name,levels)=>({name,lods:levels.map(parts=>{
  const g=mergeGeometries(parts)
  g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
  return new Map([['litter',g]])
 })})

 // A handful of ends lying together; half of them are bent where they were put out.
 const butts=Array.from({length:4},(_,k)=>{
  const list=Array.from({length:7},()=>({a:r()*2*PI,d:.03+.24*r()**.8,turn:r()*2*PI,bend:r()<.5?.5+r():0,length:.021+.012*r()}))
  return model('butts'+k,[8,4].map(sides=>list.map(q=>shape(tiled(new T.CylinderGeometry(.0039,.0039,q.length,sides,3),TILE.butt),p=>{p.z+=q.bend*max(0,p.y)**2*60;p.x*=1-.25*Number(p.y>0)})
   .rotateZ(PI/2).translate(cos(q.a)*q.d,.0036,sin(q.a)*q.d).rotateY(q.turn))))
 })
 const cap=model('cap',[14,7].map(sides=>[tiled(new T.CircleGeometry(.013,sides),TILE.cap).rotateX(-PI/2).translate(0,.006,0),
  tiled(new T.CylinderGeometry(.013,.0158,.006,sides,1,true),TILE.metal).translate(0,.003,0)]))
 const papers=Array.from({length:3},(_,k)=>{
  const seed=r()*9
  return model('paper'+k,[2,1].map(detail=>[grounded(shape(tiled(new T.IcosahedronGeometry(.034,detail),TILE.paper),p=>{
   // The same crumples for corners shared between the triangles.
   const n=sin(p.x*190+seed)*sin(p.y*170+seed*2)*sin(p.z*210+seed*3)
   p.multiplyScalar(1+.38*n);p.y*=.72
  }))]))
 })
 const cans=Array.from({length:2},(_,k)=>model('can'+k,[[18,7],[9,3]].map(([sides,rings])=>{
  const crush=(/** @type {T.Vector3} */p)=>{
   const pinch=1-.45*Math.exp(-((p.y-(k?.02:-.01))**2)/.0011)
   p.z=p.z*(k?.34:.62)*pinch+.006*sin(p.y*95+k)*(1-abs(p.y)/.07);p.x*=1+.18*(1-pinch);p.y*=.95
  }
  return [shape(tiled(new T.CylinderGeometry(.033,.033,.118,sides,rings,true),TILE.can),crush),
   ...[-1,1].map(end=>shape(tiled(new T.CylinderGeometry(end>0?.028:0,end>0?0:.028,.002,sides,1),TILE.metal).translate(0,end*.059,0),crush))]
   .map(g=>g.rotateX(PI/2).translate(0,k?.0125:.021,0))
 })))
 const cup=model('cup',[16,8].map(sides=>[tiled(new T.CylinderGeometry(.041,.029,.105,sides,2,true),TILE.cup),tiled(new T.CylinderGeometry(.029,.029,.001,sides),TILE.paper).translate(0,-.05,0)]
  .map(g=>g.rotateZ(PI/2-.115).translate(0,.035,0))))
 const flyer=model('flyer',[7,3].map(n=>[shape(tiled(new T.PlaneGeometry(.148,.21,n,n),TILE.flyer).rotateX(-PI/2),p=>{p.y=.003+.011*(1+sin(p.x*34+p.z*21))*(.35+abs(p.z)*6)*abs(sin(p.z*17+1))})]))

 const up=new T.Vector3(0,1,0),one=new T.Vector3(1,1,1)
 /** @param {import('./lod.js').Model} m @param {number} x @param {number} y @param {number} z @param {number[]} limits */
 const put=(m,x,y,z,limits)=>{const k=.6+.35*r();lod.place(m,new T.Matrix4().compose(new T.Vector3(x,y+.001,z),new T.Quaternion().setFromAxisAngle(up,r()*2*PI),one),{limits,color:new T.Color(k,k*.98,k*.94)})}
 const TINY=[2.5,9],SMALL=[4,24]
 function drop(/** @type {number} */x,/** @type {number} */y,/** @type {number} */z){
  const pick=r()
  if(pick<.56)put(butts[floor(r()*4)],x,y,z,TINY)
  else if(pick<.72)put(cap,x,y,z,TINY)
  else if(pick<.86)put(papers[floor(r()*3)],x,y,z,SMALL)
  else if(pick<.93)put(cans[floor(r()*2)],x,y,z,SMALL)
  else if(pick<.97)put(cup,x,y,z,SMALL)
  else put(flyer,x,y,z,SMALL)
 }
 // Around the bins and in front of the benches (their +z side).
 for(const o of [...lod.objects]){
  const bin=/^bin/.test(o.model.name)
  if(!bin&&o.model.name!=='bench')continue
  const front=new T.Vector3(0,0,1).transformDirection(o.matrix)
  for(let i=0;i<(bin?7:5);i++){
   const a=r()*2*PI,d=bin?.42+.6*r()**1.5:.6*r(),shift=bin?0:.62
   drop(o.centre.x+cos(a)*d+front.x*shift,o.centre.y,o.centre.z+sin(a)*d+front.z*shift)
  }
 }
 // The kerbs. The line of the stairs stays clear, as for the gravel.
 for(let i=0;i<95;i++){
  const a=(r()-.5)*82
  if(abs(a)<2.4)continue
  const [x,z]=roadPoint(a,r()<.6?2.8+.35*r()**2:11.45-.35*r()**2)
  drop(x,H-.004,z)
 }
 for(let i=0;i<16;i++){
  // The back corners of the treads and the edges of the landing.
  const landing=i<6,k=1+floor(r()*(NA+NB-3)),start=k<NA-1?k*RUN:B0+(k-NA+1)*RUN
  const s=landing?LA+r()*(B0-LA-.3):start+.07+.12*r(),n=(r()<.5?-1:1)*(STAIR_HALF-.1-.3*r()**2),[x,z]=toWorld(s,n)
  // A group of ends would reach over the edge of a step.
  if(landing)drop(x,stairY(s),z)
  else put(r()<.6?cap:papers[floor(r()*3)],x,stairY(s),z,SMALL)
 }
 const texture=canvasTexture(SIZE,SIZE,g=>drawLitter(g,series(271)))
 return {litter:new T.MeshStandardMaterial({map:texture,roughness:.68,side:T.DoubleSide})}
}
