// @ts-check
import * as T from 'three'
import {toWorld,stairY,phi,line,walkOutline,onPath,H,RUN,NA,NB,B0,LA,STAIR_HALF,WALL} from './path.js'
import {series} from './wear.js'

const {PI,cos,sin,abs,floor,max,min}=Math
const WIDTH=1024,HEIGHT=2048

/** Pixel rectangles in the shared texture: [x, y, width, height]. */
const square=(/** @type {number} */i)=>[(i%4)*256,floor(i/4)*256,256,256]
const wide=(/** @type {number} */i)=>[(i%2)*512,512+floor(i/2)*256,512,256]
const STICKERS=[...Array.from({length:8},(_,i)=>({rect:square(i),w:.085,h:.085})),...Array.from({length:4},(_,i)=>({rect:wide(i),w:.15,h:.075}))]
const GUM=Array.from({length:8},(_,i)=>[i%8*128,1024,128,128])
const STAINS=Array.from({length:4},(_,i)=>[i*256,1152,256,256])
/** Survey paint: water, telephone, excavation corner, a stretch of dashed line. */
const MARKS=Array.from({length:4},(_,i)=>[i*256,1408,256,256])
const TAGS=[...Array.from({length:2},(_,i)=>({rect:[i*512,1664,512,256],w:.62,h:.31})),...Array.from({length:4},(_,i)=>({rect:[i*256,1920,256,128],w:.3,h:.15}))]

/**
 * The drawings of all marks on one canvas. The stickers belong to made-up skate crews and shops.
 * @param {CanvasRenderingContext2D} g @param {()=>number} r
 */
function drawAtlas(g,r){
 const text=(/** @type {string} */t,x=0,y=0,size=40,fill='#fff',font='900 {}px Arial',width=230)=>{
  g.fillStyle=fill;g.font=font.replace('{}',String(size));g.textAlign='center';g.textBaseline='middle';g.fillText(t,x,y,width)
 }
 const disc=(/** @type {number} */radius,/** @type {string} */fill)=>{g.fillStyle=fill;g.beginPath();g.arc(0,0,radius,0,7);g.fill()}
 const card=(/** @type {number} */w,/** @type {number} */h,/** @type {string} */fill,k=14)=>{g.fillStyle=fill;g.beginPath();g.roundRect(-w/2,-h/2,w,h,k);g.fill()}
 /** @type {(()=>void)[]} */
 const art=[
  ()=>{disc(116,'#f3efe2');disc(104,'#d8402c');text('KINK',0,-26,74,'#f3efe2');text('CITY',0,42,74,'#f3efe2')},
  ()=>{ // a wheel
   disc(116,'#15181c');disc(100,'#f2c230');disc(48,'#15181c');disc(36,'#d9d9d4');disc(14,'#15181c')
   for(let i=0;i<7;i++){g.save();g.rotate(i*PI*2/7);g.fillStyle='#15181c';g.beginPath();g.arc(0,-27,5,0,7);g.fill();g.restore()}
  },
  ()=>{card(228,228,'#1b4d6e');g.fillStyle='#f7a452';g.beginPath();g.arc(0,20,64,PI,0);g.fill();g.fillStyle='#f3efe2';g.fillRect(-92,24,184,7);text('LA MESITA',0,-78,38,'#f3efe2');text('LOCALS',0,72,50,'#f3efe2')},
  ()=>{disc(116,'#eee9da');disc(108,'#22262a');text('98',0,-10,118,'#eee9da','italic 900 {}px Arial');text('MM CREW',0,64,28,'#f2c230')},
  ()=>{ // a grumpy face
   disc(114,'#8ecf6a');g.fillStyle='#15181c';for(const x of [-38,38]){g.beginPath();g.arc(x,-20,15,0,7);g.fill()}
   g.strokeStyle='#15181c';g.lineWidth=11;g.beginPath();g.arc(0,72,46,PI*1.2,PI*1.8);g.moveTo(-66,-58);g.lineTo(-20,-42);g.moveTo(66,-58);g.lineTo(20,-42);g.stroke()
  },
  ()=>{card(224,224,'#f3efe2',6);for(let y=0;y<7;y++)for(let x=0;x<7;x++)if((x+y)%2){g.fillStyle='#17191b';g.fillRect(-105+x*30,-105+y*30,30,30)}card(204,62,'#d8402c',4);text('GRIND',0,2,52)},
  ()=>{g.fillStyle='#f2c230';g.beginPath();g.moveTo(0,-114);g.lineTo(116,96);g.lineTo(-116,96);g.fill();g.strokeStyle='#17191b';g.lineWidth=9;g.lineJoin='round';g.beginPath();g.moveTo(0,-88);g.lineTo(92,82);g.lineTo(-92,82);g.closePath();g.stroke();text('WAX',0,20,48,'#17191b');text('AHEAD',0,60,32,'#17191b')},
  ()=>{card(228,228,'#6b3fa0',114);text('SOUL',0,-30,72,'#f7d9ff','italic 900 {}px Georgia');text('SIDE UP',0,38,42,'#f7d9ff')},
  ()=>{card(484,228,'#c62f2b',22);text('HELLO',0,-78,58);text('my name is',0,-38,28,'#fff','700 {}px Arial');g.fillStyle='#f5f3ec';g.fillRect(-242,-14,484,96);text('topsoul',0,34,86,'#1c2b6b','italic 700 {}px "Segoe Script", "Comic Sans MS", cursive',440)},
  ()=>{card(484,220,'#14171a',10);text('SOUL PLATE CO.',0,-24,66,'#f3efe2','900 {}px Arial Narrow, Arial',440);g.fillStyle='#d8402c';g.fillRect(-220,24,440,9);text('EST. 1998  ·  HAND GROUND',0,64,30,'#f3efe2','700 {}px Arial',420)},
  ()=>{card(484,220,'#f3efe2',10);text('ALLEY OOP',0,-26,88,'#1b4d6e','italic 900 {}px Arial',450);text('RADIO  88.0 FM',0,58,46,'#d8402c','900 {}px Arial',440)},
  ()=>{card(484,220,'#e9e4d6',6);g.fillStyle='#22262a';for(let x=-215;x<215;){const w=2+floor(r()*4)*2;g.fillRect(x,-88,w,108);x+=w+3+r()*8}text('KEEP ON ROLLING',0,62,46,'#22262a','900 {}px Arial',430)}
 ]
 STICKERS.forEach(({rect:[x,y,w,h]},i)=>{
  g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.translate(x+w/2,y+h/2);art[i]()
  // Sun-bleached and scratched, with torn corners and edges.
  g.globalCompositeOperation='source-atop'
  g.fillStyle=`rgba(214,205,184,${.1+.2*r()})`;g.fillRect(-w/2,-h/2,w,h)
  for(let k=0;k<26;k++){g.fillStyle=`rgba(52,43,34,${.03+.08*r()})`;g.fillRect((r()-.5)*w,(r()-.5)*h,2+r()*5,14+r()*70)}
  g.globalCompositeOperation='destination-out'
  for(let k=0;k<16;k++){g.lineWidth=.8+r()*2.4;g.strokeStyle=`rgba(0,0,0,${.4+.6*r()})`;const a=(r()-.5)*w,b=(r()-.5)*h;g.beginPath();g.moveTo(a,b);g.lineTo(a+(r()-.5)*90,b+(r()-.5)*40);g.stroke()}
  for(let k=0;k<5+r()*7;k++){
   const a=r()*2*PI,cx=cos(a)*w*.47,cy=sin(a)*h*.47,size=6+r()**2*34
   g.fillStyle='#000';g.beginPath()
   for(let j=0;j<9;j++)g.lineTo(cx+cos(j*.7)*size*(.5+r()*.6),cy+sin(j*.7)*size*(.5+r()*.6))
   g.fill()
  }
  g.restore()
 })
 // Trodden gum: grey-white shapes, coloured per piece in the game.
 for(const [x,y,w] of GUM){
  g.save();g.translate(x+w/2,y+w/2)
  const lobes=[2+floor(r()*2),4+floor(r()*3)],turn=r()*6,flat=.78+.22*r()
  for(const [size,shade,alpha] of [[50,120,.35],[46,176,.9],[37,205,.8]]){
   g.fillStyle=`rgba(${shade},${shade},${shade},${alpha})`;g.beginPath()
   for(let a=0;a<6.28;a+=.13){const q=size*(1+.1*sin(a*lobes[0]+turn)+.06*sin(a*lobes[1]+turn*2));g.lineTo(cos(a)*q,sin(a)*q*flat)}
   g.fill()
  }
  for(let k=0;k<26;k++){g.fillStyle=`rgba(60,60,60,${.1+.3*r()})`;g.beginPath();g.arc((r()-.5)*62,(r()-.5)*56,1+r()*3,0,7);g.fill()}
  g.restore()
 }
 drawPaint(g,r)
 // Spilled drinks: a faint pool with a darker rim and splashes.
 for(const [x,y,w] of STAINS){
  g.save();g.beginPath();g.rect(x+3,y+3,w-6,w-6);g.clip();g.translate(x+w/2,y+w/2)
  const turn=r()*6
  const pool=(/** @type {number} */size)=>{g.beginPath();for(let a=0;a<6.28;a+=.09){const q=size*(1+.16*sin(a*2+turn)+.1*sin(a*3+turn*3)+.05*sin(a*7+turn));g.lineTo(cos(a)*q,sin(a)*q*.8)}g.closePath()}
  pool(82);g.fillStyle='rgba(255,255,255,.34)';g.fill();g.strokeStyle='rgba(255,255,255,.3)';g.lineWidth=5;g.stroke()
  pool(52);g.fillStyle='rgba(255,255,255,.12)';g.fill()
  for(let k=0;k<16;k++){const a=turn+r()*1.7,d=80+r()*40;g.fillStyle='rgba(255,255,255,.4)';g.beginPath();g.arc(cos(a)*d,sin(a)*d*.85,1.5+r()*5,0,7);g.fill()}
  g.restore()
 }
}

/**
 * Spray and marker paint: the utility companies' marks (blue water, orange telephone, white
 * excavation limits) and a few faded tags.
 * @param {CanvasRenderingContext2D} g @param {()=>number} r
 */
function drawPaint(g,r){
 /** One tile: soft spray, then drips and wear. @param {number[]} rect @param {string} colour @param {number} width @param {number} wear @param {()=>void} draw */
 function spray([x,y,w,h],colour,width,wear,draw){
  g.save();g.beginPath();g.rect(x+3,y+3,w-6,h-6);g.clip();g.translate(x+w/2,y+h/2)
  g.strokeStyle=g.fillStyle=g.shadowColor=colour;g.lineWidth=width;g.lineCap=g.lineJoin='round';g.shadowBlur=width*.8;g.textAlign='center';g.textBaseline='middle'
  draw()
  g.shadowBlur=0
  for(let i=0;i<150;i++){g.globalAlpha=.15+.5*r();g.beginPath();g.arc((r()-.5)*w*.9,(r()-.5)*h*.9,.5+r()*1.1,0,7);if(r()<.35)g.fill()}
  g.globalAlpha=1;g.globalCompositeOperation='destination-out'
  for(let i=0;i<w*h/65536*wear;i++){g.fillStyle=`rgba(0,0,0,${.25+.7*r()})`;g.beginPath();g.ellipse((r()-.5)*w,(r()-.5)*h,1+r()**3*13,.8+r()**2*4,r()*3,0,7);g.fill()}
  g.restore()
 }
 const line=(/** @type {number[][]} */points)=>{g.beginPath();for(const [x,y] of points)g.lineTo(x,y);g.stroke()}
 const word=(/** @type {string} */t,/** @type {number} */y,/** @type {number} */size,font='"Comic Sans MS", cursive')=>{g.font='700 '+size+'px '+font;g.fillText(t,0,y)}
 spray(MARKS[0],'#2f7fd0',11,420,()=>{line([[-104,46],[100,46]]);line([[66,16],[102,46],[66,78]]);word('W 6"',-34,84)})
 spray(MARKS[1],'#ef7a1f',11,420,()=>{line([[-100,52],[100,52]]);line([[-66,24],[-102,52],[-66,82]]);word('TEL',-32,88)})
 spray(MARKS[2],'#ecebe4',12,420,()=>{line([[-92,30],[-92,-92],[30,-92]]);word('USA',24,66)})
 spray(MARKS[3],'#2f7fd0',12,420,()=>{line([[-104,0],[-42,2]]);line([[36,-2],[100,1]])})
 // Tags, drawn as strokes in one movement.
 spray(TAGS[0].rect,'#22262c',13,900,()=>{g.transform(1,0,-.22,1,0,0);word('kiNk98',-8,124);line([[-190,72],[60,62],[196,78]])})
 spray(TAGS[1].rect,'#b4b8bd',12,900,()=>{g.transform(1,0,-.18,1,0,0);word('SoLO*',-6,138,'"Segoe Script", "Comic Sans MS", cursive');line([[-150,84],[170,70]])})
 spray(TAGS[2].rect,'#15181c',7,120,()=>{word('AO crew',0,52)})
 spray(TAGS[3].rect,'#2a3f8f',7,120,()=>{word('miZu',0,68)})
 spray(TAGS[4].rect,'#15181c',7,120,()=>{word('LM 8800',0,46)})
 spray(TAGS[5].rect,'#9c2a24',7,120,()=>{word('rOLL!',0,64)})
}

/**
 * Chewing gum and spills on the paving, stickers on the street furniture. Everything is one mesh
 * with one texture. The stickers are projected onto the real surfaces with rays.
 * @param {object} o
 * @param {(along:number,across:number)=>[number,number]} o.roadPoint
 * @param {(w:number,h:number,paint:(g:CanvasRenderingContext2D,w:number,h:number)=>void)=>T.Texture} o.canvasTexture
 * @param {T.Mesh[]} o.metalwork  lamp posts, sign plates and sign posts, in world space
 * @param {ReturnType<typeof import('./lod.js').createLod>} o.lod
 * @param {T.Scene} o.scene
 */
export function createDecals({roadPoint,canvasTexture,metalwork,lod,scene}){
 const r=series(60493)
 /** @type {number[]} */const pos=[]
 /** @type {number[]} */const nor=[]
 /** @type {number[]} */const uv=[]
 /** @type {number[]} */const col=[]
 const push=(/** @type {T.Vector3} */p,/** @type {T.Vector3} */n,/** @type {number[]} */[x,y,w,h],/** @type {number} */u,/** @type {number} */v,/** @type {number[]} */c)=>{
  pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);uv.push((x+u*w)/WIDTH,1-(y+(1-v)*h)/HEIGHT);col.push(...c)
 }

 // ---- on the ground
 const up=new T.Vector3(0,1,0),corners=[[0,0],[1,1],[1,0],[0,0],[0,1],[1,1]]
 function flat(/** @type {number[]} */rect,/** @type {number} */x,/** @type {number} */y,/** @type {number} */z,/** @type {number} */size,/** @type {number[]} */c){
  const a=r()*2*PI,ca=cos(a)*size,sa=sin(a)*size
  for(const [u,v] of corners)push(new T.Vector3(x+(u-.5)*ca+(v-.5)*sa,y+.002,z-(u-.5)*sa+(v-.5)*ca),up,rect,u,v,c)
 }
 /** Painted sign on the ground, reading along (dx,dz). @param {number[]} rect @param {number} x @param {number} y @param {number} z @param {number} dx @param {number} dz @param {number} size */
 function painted(rect,x,y,z,dx,dz,size){
  const l=Math.hypot(dx,dz)/size,ux=dx/l,uz=dz/l
  // The top of the drawing points to the left of the reading direction.
  for(const [u,v] of [...corners].reverse())push(new T.Vector3(x+(u-.5)*ux+(v-.5)*uz,y+.0015,z+(u-.5)*uz-(v-.5)*ux),up,rect,u,v,[.5,.5,.5])
 }
 function gum(/** @type {number} */x,/** @type {number} */y,/** @type {number} */z){
  // Most pieces are black with dirt; a few are fresh.
  const old=r()<.82,k=old?.035+.05*r():.15+.19*r()
  flat(GUM[floor(r()*8)],x,y,z,.022+.03*r(),old?[k,k*.97,k*.93]:[k*1.15,k*(.8+.15*r()),k*.85])
 }
 const spill=(/** @type {number} */x,/** @type {number} */y,/** @type {number} */z)=>flat(STAINS[floor(r()*4)],x,y,z,.3+.5*r()**2,[.035,.027,.02])
 const pavement=(/** @type {number} */b)=>b>.12&&b<2.5||b>11.62&&b<14.05
 function street(/** @type {number} */a,/** @type {number} */b,/** @type {number} */count,/** @type {number} */spread){
  for(let i=0;i<count;i++){
   const q=r()*2*PI,d=spread*r()**.7,at=a+cos(q)*d,off=b+sin(q)*d
   if(!pavement(off)||abs(at)>44)continue
   const [x,z]=roadPoint(at,off)
   i%23===5?spill(x,H+.001,z):gum(x,H+.001,z)
  }
 }
 // People stand around benches, bins and at the head of the stairs.
 for(const a of [-14,9,29]){street(a,12.9,45,1.7);street(a+1.6,12.9,30,.9)}
 street(0,1.4,120,3.2)
 for(let i=0;i<420;i++){
  const [x,z]=roadPoint((r()-.5)*86,r()<.6?.15+r()*2.3:11.65+r()*2.35)
  i%40?gum(x,H+.001,z):spill(x,H+.001,z)
 }
 for(let i=0;i<130;i++){
  // The treads, clear of the yellow edge and the riser behind; then the landing.
  const landing=i%3===0,k=floor(r()*(NA+NB-1)),start=k<NA-1?k*RUN:B0+(k-NA+1)*RUN
  if(!landing&&k>=NA+NB-2)continue
  const s=landing?LA-RUN+.1+r()*(B0-LA+RUN-.32):start+.04+r()*(RUN-.21)
  const [x,z]=toWorld(s,(r()-.5)*2*(STAIR_HALF-.08))
  landing&&r()<.08?spill(x,stairY(s),z):gum(x,stairY(s),z)
 }
 for(let i=0;i<300;i++){
  const edge=walkOutline[floor(r()*walkOutline.length)],x=edge.x+(r()-.5)*3,z=edge.y+(r()-.5)*3
  // Whole pieces only: nothing hangs over the edge of the slab.
  if(onPath(x-.03,z-.03)&&onPath(x+.03,z+.03)&&onPath(x-.03,z+.03)&&onPath(x+.03,z-.03)&&(x>21||abs(z)<STAIR_HALF-.1))gum(x,.001,z)
 }

 // ---- survey paint around the covers, the hydrant and the telephone cabinets
 for(const [k,a,b,dir,size] of [[0,-7.6,8.5,1,.95],[3,-6.2,8.5,1,.95],[3,-4.6,8.45,1,.95],[1,-9.6,12.7,-1,.7],[2,-10.9,10.7,1,.8],[0,16.4,8.3,-1,.9],[3,17.9,8.35,1,.95],[0,-20.9,10.9,1,.8],[1,30.6,12.8,1,.7],[2,4.7,4.1,1,.75],[0,5.9,4.6,-1,.8]]){
  const [x,z]=roadPoint(a,b),[x1,z1]=roadPoint(a+dir,b)
  painted(MARKS[k],x,b>11.5?H+.001:H-.004,z,x1-x,z1-z,size)
 }
 // ---- tags on the inner faces of the retaining walls; they follow the slope like the wall does
 for(const [k,s,side] of [[0,LA+1.2,1],[1,B0+2.6,-1],[4,3.4,1],[3,LA+.7,-1],[5,B0+6.2,1]]){
  const {rect,w,h}=TAGS[k],n=STAIR_HALF*side,size=k<2?1:.8,steps=8
  const point=(/** @type {number} */u,/** @type {number} */v)=>{
   // Seen from the stairs the right-hand wall reads uphill, the left-hand one downhill.
   const at=s-(u-.5)*w*size*side,[x,z]=toWorld(at,n-side*.003)
   return new T.Vector3(x,line(at)+WALL-.1-(1-v)*h*size*.86,z)
  }
  const f=phi(s),face=new T.Vector3(sin(f)*side,0,-cos(f)*side)
  for(let i=0;i<steps;i++)for(const [u,v] of [...corners].reverse())push(point((i+u)/steps,v),face,rect,(i+u)/steps,v,[.8,.8,.8])
 }

 // ---- stickers
 const ray=new T.Raycaster(),turned=new T.Vector3()
 let stuck=0
 /**
  * Project one sticker onto the meshes, looking along `dir` (horizontal) at the point `at`.
  * @param {T.Object3D[]} meshes @param {T.Vector3} at @param {T.Vector3} dir @param {number} [size] @param {{rect:number[],w:number,h:number}} [what]
  */
 function stick(meshes,at,dir,size=1,what=STICKERS[floor(r()*STICKERS.length)]){
  const {rect,w,h}=what,tilt=(r()-.5)*(r()<.2?1.4:.34),grid=4,k=size*(.85+.35*r())
  const right=new T.Vector3().crossVectors(dir,up).normalize(),light=.62+.3*r()
  /** @type {({p:T.Vector3,n:T.Vector3}|null)[]} */const hits=[]
  for(let j=0;j<=grid;j++)for(let i=0;i<=grid;i++){
   const u=(i/grid-.5)*w*k,v=(j/grid-.5)*h*k
   const origin=at.clone().addScaledVector(right,u*cos(tilt)-v*sin(tilt)).addScaledVector(up,u*sin(tilt)+v*cos(tilt)).addScaledVector(dir,-.7)
   ray.set(origin,dir);ray.far=1.4
   const hit=ray.intersectObjects(meshes,false).find(q=>q.face&&turned.copy(q.face.normal).transformDirection(q.object.matrixWorld).dot(dir)<-.2)
   hits.push(hit?{p:hit.point.addScaledVector(turned,.0025),n:turned.clone()}:null)
  }
  // Half a sticker in the air, or one folded over an edge, would look wrong.
  const depth=hits.filter(q=>q).map(q=>/** @type {{p:T.Vector3}} */(q).p.dot(dir))
  if(depth.length<hits.length||max(...depth)-min(...depth)>.035)return false
  for(let j=0;j<grid;j++)for(let i=0;i<grid;i++)for(const [a,b] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
   const q=/** @type {{p:T.Vector3,n:T.Vector3}} */(hits[(j+b)*(grid+1)+i+a])
   push(q.p,q.n,rect,(i+a)/grid,(j+b)/grid,[light,light,light])
  }
  stuck++
  return true
 }
 /** Several stickers around an upright at (x,z). @param {T.Object3D[]} meshes @param {number} x @param {number} y @param {number} z @param {number} count @param {number[]} heights @param {number} [size] @param {number} [side]  angle of the side that most of them face */
 function around(meshes,x,y,z,count,[lo,hi],size,side){
  for(let i=0;i<count;i++){
   const a=side!==undefined&&i%4?side+PI+(r()-.5)*2.4:r()*2*PI
   stick(meshes,new T.Vector3(x,y+lo+(hi-lo)*r(),z),new T.Vector3(cos(a),0,sin(a)),size)
  }
 }
 for(const m of metalwork)m.updateWorldMatrix(true,false)
 for(let a=-36;a<=36;a+=18)for(const [at,b] of [[a+4.5,2],[a-4.5,12.2]]){
  const [x,z]=roadPoint(at,b)
  around(metalwork,x,H,z,4+floor(r()*7),[.75,1.95],.9)
 }
 {
  // The post beside the run-up is seen from the street on every run.
  const [x,z]=toWorld(-2,-3.4),[sx,sz]=toWorld(-8,-1)
  around(metalwork,x,H,z,17,[.75,2.05],.95,Math.atan2(sz-z,sx-x))
 }
 // Backs of the sign plates.
 for(const [a,b,turn] of [[27,2.45,0],[-26,12,PI],[-11.5,2.45,PI/2],[15,2.45,PI/2]]){
  const [x,z]=roadPoint(a,b),[x1,z1]=roadPoint(a+1,b),face=Math.atan2(x1-x,z1-z)+turn
  const front=new T.Vector3(sin(face),0,cos(face)),side=new T.Vector3(front.z,0,-front.x)
  for(let i=0;i<4;i++)stick(metalwork,new T.Vector3(x,H+2.2+.44*r(),z).addScaledVector(side,(i%2?1:-1)*(.1+.1*r())),front,1)
 }
 {
  const [x,z]=toWorld(-1.6,3.15),face=-phi(-1.6)-PI/2,front=new T.Vector3(sin(face),0,cos(face)),side=new T.Vector3(front.z,0,-front.x)
  for(const [u,y] of [[-.13,2.2],[.13,2.45],[.12,2.2],[-.12,2.5]])stick(metalwork,new T.Vector3(x,H+y,z).addScaledVector(side,u),front,.95)
 }
 // The model pack's cabinets, bins and utility poles. Rays use the finest level of detail.
 for(const o of lod.objects){
  const count={cabinet:16,bin:3,binrust:2,pole:3,poleplain:4}[o.model.name]
  const shape=o.model.lods[0].get('street')
  if(!count||!shape)continue
  const mesh=new T.Mesh(shape,new T.MeshBasicMaterial({side:T.DoubleSide}))
  mesh.matrixWorld.copy(o.matrix)
  const {x,y,z}=o.centre
  if(o.model.name==='cabinet'){
   // Flat fronts: spread over the four sides.
   const box=new T.Box3().setFromBufferAttribute(/** @type {T.BufferAttribute} */(shape.attributes.position)),span=box.getSize(new T.Vector3())
   // One marker tag on each broad side, then the stickers partly over it.
   for(const flip of [-1,1])stick([mesh],new T.Vector3(0,span.y*.62,0).applyMatrix4(o.matrix),new T.Vector3(0,0,flip).transformDirection(o.matrix),.95,TAGS[2+floor(r()*4)])
   for(let i=0;i<count;i++){
    const wideSide=r()<.7,flip=r()<.5?-1:1,dir=(wideSide?new T.Vector3(0,0,flip):new T.Vector3(flip,0,0)).transformDirection(o.matrix)
    const across=(r()-.5)*.8*(wideSide?span.x:span.z),point=new T.Vector3(wideSide?across:0,span.y*(.35+.5*r()),wideSide?0:across).applyMatrix4(o.matrix)
    stick([mesh],point,dir,1.05)
   }
  }else around([mesh],x,y,z,count,o.model.name.startsWith('bin')?[.35,.7]:[1.1,1.9],1)
  mesh.material.dispose()
 }

 const atlas=canvasTexture(WIDTH,HEIGHT,g=>drawAtlas(g,series(815)))
 atlas.wrapS=atlas.wrapT=T.ClampToEdgeWrapping
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('normal',new T.Float32BufferAttribute(nor,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setAttribute('color',new T.Float32BufferAttribute(col,3))
 // The frame's alpha channel carries roughness for the reflections, so it is left untouched.
 const material=new T.MeshStandardMaterial({map:atlas,vertexColors:true,roughness:.62,transparent:true,depthWrite:false,
  polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
  blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})
 const mesh=new T.Mesh(g,material)
 mesh.name='decals';mesh.receiveShadow=true;mesh.renderOrder=1
 scene.add(mesh)
 return {stickers:stuck,triangles:pos.length/9}
}
