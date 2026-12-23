// @ts-check
import * as T from 'three'
import {series} from './wear.js'

const {PI,sin,cos,floor}=Math
const SIZE=512
/** Pixel rectangles in the texture: [x, y, width, height]. */
const TILE={door:[0,0,192,256],mail:[192,0,160,160],panel:[352,0,64,128],lamp:[416,0,32,32],mat:[416,32,96,64],
 stucco:[0,256,128,128],concrete:[128,256,128,128],zinc:[256,256,128,128],dark:[384,256,64,64],clay:[448,256,64,64],white:[384,320,128,64],louvre:[256,160,96,96]}
/** House numbers of the nine buildings. */
const NUMBERS=['4201','4205','4209','4213','4300','4304','4308','4312','4316']
const plate=(/** @type {number} */i)=>[(i%5)*96,400+floor(i/5)*48,96,48]

/** @param {CanvasRenderingContext2D} g @param {()=>number} r @param {boolean} glow  only what shines */
function drawDetails(g,r,glow){
 const fill=(/** @type {number[]} */[x,y,w,h],/** @type {string|CanvasGradient} */c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
 fill([0,0,SIZE,SIZE],glow?'#000':'#8d8b86')
 // Two glazed door leaves with the lit hall behind them.
 if(!glow)fill(TILE.door,'#3a2f28')
 for(const x of [14,102])for(const [y,h] of [[14,120],[146,56]]){
  const hall=g.createLinearGradient(0,y,0,y+h)
  hall.addColorStop(0,glow?'#5a3b1c':'#b08a5c');hall.addColorStop(1,glow?'#1c1108':'#4a3c30')
  fill([x,y,76,h],hall)
  if(!glow){fill([x,y,76,2],'#1b1613');fill([x,y,2,h],'#1b1613');g.fillStyle='rgba(214,226,232,.16)';g.beginPath();g.moveTo(x+8,y+h);g.lineTo(x+44,y);g.lineTo(x+62,y);g.lineTo(x+26,y+h);g.fill()}
 }
 fill(TILE.lamp,glow?'#ffc98a':'#ffe9c8')
 if(glow)return
 fill([94,0,4,256],'#171310');for(const x of [84,102])fill([x,112,6,46],'#c4beb0')
 for(const x of [14,102])fill([x,216,76,28],'#75706a')
 // Post boxes: four by three small doors over two parcel doors.
 fill(TILE.mail,'#8f9290')
 for(let i=0;i<12;i++){
  const x=196+i%4*38.5,y=6+floor(i/4)*34
  fill([x,y,36,31],'#55595a');fill([x+1,y+1,34,29],'#a3a6a3');fill([x+16,y+20,5,5],'#3b3d3e');fill([x+9,y+6,18,7],'#d8d5ca')
 }
 for(const x of [196,273]){fill([x,110,74,44],'#55595a');fill([x+1,111,72,42],'#9b9e9b');fill([x+60,130,6,6],'#3b3d3e')}
 // Door phone: camera, loudspeaker and call buttons.
 fill(TILE.panel,'#b7b8b5');fill([356,4,56,120],'#a6a8a6');g.fillStyle='#15171a';g.beginPath();g.arc(384,18,8,0,7);g.fill()
 for(let i=0;i<5;i++)fill([370,32+i*4,28,2],'#4a4c4e')
 for(let i=0;i<10;i++){fill([360,58+floor(i/2)*13,0,0],'#000');fill([360+i%2*26,58+floor(i/2)*13,16,9],'#e8e4d8');fill([378+i%2*26,60+floor(i/2)*13,5,5],'#54575a')}
 fill(TILE.mat,'#2c2a28');fill(TILE.stucco,'#cfc0a8');fill(TILE.concrete,'#a29e95');fill(TILE.zinc,'#9da0a0')
 fill(TILE.dark,'#35373a');fill(TILE.clay,'#96583d');fill(TILE.white,'#d6d5cf')
 fill(TILE.louvre,'#4b4e50');for(let y=164;y<254;y+=9)fill([260,y,88,5],'#8a8d8c')
 g.textAlign='center';g.textBaseline='middle';g.font='700 34px Arial'
 NUMBERS.forEach((t,i)=>{const [x,y,w,h]=plate(i);fill([x,y,w,h],'#23262a');g.fillStyle='#e9e5d8';g.fillText(t,x+w/2,y+h/2+2)})
 // Grime: fine grain everywhere, streaks that run down from the top of the large plain tiles.
 for(let i=0;i<2600;i++)fill([r()*SIZE,r()*400,1+r()*3,1+r()*3],`rgba(${r()<.5?'40,34,28':'230,224,212'},${.03+.09*r()})`)
 for(const [x,y,w,h] of [TILE.stucco,TILE.concrete,TILE.zinc,TILE.white])for(let i=0;i<16;i++)fill([x+r()*(w-5),y,1+r()*4,h*(.2+.7*r())],'rgba(58,48,38,.1)')
}

/**
 * Entrances, post boxes and everything that stands on the roofs of the nearby apartment blocks.
 * One texture, one batch. dallas/neighbourhood.js says where the parts go.
 * @param {object} o
 * @param {(w:number,h:number,paint:(g:CanvasRenderingContext2D,w:number,h:number)=>void)=>T.Texture} o.canvasTexture
 * @param {(list:T.BufferGeometry[])=>T.BufferGeometry} o.mergeGeometries
 * @param {number} [o.glow]  strength of the entrance lamps
 */
export function createBuildingDetails({canvasTexture,mergeGeometries,glow=1}){
 const paint=(/** @type {boolean} */glow)=>canvasTexture(SIZE,SIZE,g=>drawDetails(g,series(7741),glow))
 const material=new T.MeshStandardMaterial({map:paint(false),emissiveMap:paint(true),emissive:0xffffff,emissiveIntensity:1.6*glow,roughness:.72,metalness:.1,side:T.DoubleSide})
 /** @param {T.BufferGeometry} g @param {number[]} tile */
 function tiled(g,[x,y,w,h]){
  const uv=/** @type {T.BufferAttribute} */(g.attributes.uv)
  for(let i=0;i<uv.count;i++)uv.setXY(i,(x+1+uv.getX(i)*(w-2))/SIZE,1-(y+1+(1-uv.getY(i))*(h-2))/SIZE)
  return g
 }
 const box=(/** @type {number[]} */[w,h,d],/** @type {number[]} */[x,y,z],/** @type {number[]} */tile)=>tiled(new T.BoxGeometry(w,h,d),tile).translate(x,y,z)
 const tube=(/** @type {number} */r0,/** @type {number} */r1,/** @type {number} */h,/** @type {number[]} */[x,y,z],/** @type {number[]} */tile,sides=10,open=false)=>tiled(new T.CylinderGeometry(r1,r0,h,sides,1,open),tile).translate(x,y+h/2,z)
 /** @param {string} name @param {T.BufferGeometry[][]} levels @returns {import('./lod.js').Model} */
 const model=(name,levels)=>({name,lods:levels.map(parts=>{
  const g=mergeGeometries(parts)
  g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
  return new Map([['building',g]])
 })})

 // The entrance: x along the wall, z away from it, y = 0 on the ground.
 const entrance=model('entrance',[0,1,2].map(level=>{
  const parts=[box([1.62,2.32,.06],[0,1.33,.235],TILE.door),
   ...[-1,1].map(s=>box([.26,3.3,1.05],[s*1.1,1.25,.52],TILE.stucco)),
   box([3,.2,1.6],[0,2.98,.8],TILE.concrete),box([3.08,.07,1.66],[0,3.1,.83],TILE.dark)]
  if(level<2)parts.push(box([2.9,.62,1.9],[0,-.14,.95],TILE.concrete),box([3.3,.52,2.3],[0,-.18,1.15],TILE.concrete),
   box([1.96,.36,.22],[0,2.7,.2],TILE.stucco),tiled(new T.CircleGeometry(.15,12).rotateX(PI/2).translate(0,2.875,.85),TILE.lamp),
   ...[-1,1].map(s=>box([.12,.24,.09],[s*1.1,2.2,1.09],TILE.lamp)))
  if(!level)parts.push(box([1.1,.02,.66],[0,.18,.66],TILE.mat),box([.17,.34,.035],[1.1,1.52,1.06],TILE.panel),
   box([.2,.37,.02],[1.1,1.52,1.05],TILE.dark),box([.17,.03,.14],[1.1,1.72,1.09],TILE.dark),
   ...[-1,1].flatMap(s=>[box([.15,.03,.12],[s*1.1,2.335,1.1],TILE.dark),box([.15,.03,.12],[s*1.1,2.065,1.1],TILE.dark),
    box([.07,2.36,.12],[s*.845,1.35,.27],TILE.dark),
    // A handrail beside the steps.
    tube(.02,.02,.92,[s*1.36,.17,1.75],TILE.dark,6),tube(.02,.02,.92,[s*1.36,.17,1.12],TILE.dark,6),
    tube(.022,.022,.72,[0,0,0],TILE.dark,6).rotateX(PI/2).translate(s*1.36,1.09,1.08)]),
   box([1.76,.07,.12],[0,2.53,.27],TILE.dark))
  return parts
 }))
 const plates=NUMBERS.map((_,i)=>model('number'+i,[[box([.62,.31,.03],[0,2.985,1.62],plate(i))]]))
 const mailboxes=model('mailboxes',[0,1].map(level=>[box([.8,.8,.42],[0,1.12,0],TILE.white),box([.76,.76,.01],[0,1.12,.212],TILE.mail),
  ...level?[box([.2,.9,.2],[0,.3,0],TILE.dark)]:[box([.2,.72,.2],[0,.36,0],TILE.dark),box([.42,.03,.42],[0,.02,0],TILE.dark),box([.86,.05,.5],[0,1.545,.02],TILE.white)]]))

 // The roof. All of them stand on y = 0.
 const cone=(/** @type {number} */r,/** @type {number} */h,/** @type {number} */y,/** @type {number[]} */tile,sides=10)=>tiled(new T.ConeGeometry(r,h,sides),tile).translate(0,y+h/2,0)
 const stack=model('stack',[10,5].map(n=>[tube(.055,.055,.62,[0,-.12,0],TILE.zinc,n),tube(.13,.06,.1,[0,-.06,0],TILE.dark,n),cone(.11,.08,.56,TILE.zinc,n)]))
 const turbine=model('turbine',[14,7].map(n=>[tube(.17,.13,.34,[0,-.1,0],TILE.zinc,n),
  ...Array.from({length:n},(_,k)=>tiled(new T.SphereGeometry(.2,2,6,k/n*2*PI,1.5*PI/n),TILE.zinc).rotateZ(.04).scale(1,.86,1).translate(0,.38,0)),tube(.07,.07,.03,[0,.54,0],TILE.zinc,n)]))
 const pots=model('pots',[12,6].map(n=>[-.17,.17].flatMap(x=>[tube(.115,.085,.42,[x,0,0],TILE.clay,n,true),tube(.105,.105,.05,[x,.36,0],TILE.clay,n)])))
 const antenna=model('antenna',[0,1].map(level=>[tube(.02,.016,2.3,[0,-.1,0],TILE.zinc,level?3:6),box([.022,.022,1.5],[0,2,0],TILE.zinc),
  ...Array.from({length:level?5:10},(_,k)=>box([.95-.05*k*(level?2:1),.011,.011],[0,2,-.7+k*(level?.35:.155)],TILE.zinc)),
  ...level?[]:[box([.09,.12,.1],[0,1.9,0],TILE.dark),box([.5,.012,.012],[0,1.55,0],TILE.zinc)]]))
 const dish=model('dish',[14,7].map(n=>[tube(.02,.02,.55,[0,-.05,0],TILE.zinc,5),
  tiled(new T.SphereGeometry(.62,n,3,0,2*PI,0,.5),TILE.white).translate(0,-.62,0).rotateX(PI/2-.62).rotateY(PI).translate(0,.62,.06),
  box([.018,.018,.42],[0,0,0],TILE.dark).rotateX(-.2).translate(0,.5,-.24),box([.05,.06,.09],[0,.55,-.45],TILE.dark)]))
 const gutter=model('gutter',[7,3].map(n=>[tiled(new T.CylinderGeometry(.075,.075,1,n,1,true,-PI/2,PI),TILE.zinc).rotateZ(PI/2)]))
 const skylight=model('skylight',[[box([1.15,.26,1.15],[0,.13,0],TILE.zinc),tiled(new T.SphereGeometry(.72,12,4,0,2*PI,0,.9),TILE.white).scale(1,.62,1).translate(0,.02,0)],
  [box([1.15,.36,1.15],[0,.18,0],TILE.zinc)]])
 const duct=model('duct',[0,1].map(level=>[box([.42,.36,3.4],[0,.42,0],TILE.zinc),box([.42,.9,.42],[0,.2,1.9],TILE.zinc),box([.5,.44,.5],[0,.42,-1.8],TILE.louvre),
  ...level?[]:[-1.2,0,1.2].flatMap(z=>[box([.47,.41,.05],[0,.42,z],TILE.zinc),box([.5,.25,.08],[0,.12,z+.3],TILE.dark)])]))
 const hatch=model('hatch',[[box([.95,2,.05],[0,1,0],TILE.dark),box([.8,.55,.03],[0,.5,.03],TILE.louvre),box([.05,.14,.06],[.36,1,.05],TILE.zinc),box([1.15,.06,.4],[0,2.1,.15],TILE.zinc)]])
 return {materials:{building:material},models:{entrance,mailboxes,stack,turbine,pots,antenna,dish,gutter,skylight,duct,hatch},plates}
}
