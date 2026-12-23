import * as T from 'three'
import {H,pathDist,toWorld,surf,SB,phi,hillY} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Street furniture: lamps along the street, globe lamps in the park, benches, bins, hydrants and
 * utility poles from the model pack, the painted park entrance sign and the traffic signs.
 */
export function createFurniture({roadPoint,canopyShade,add,mergeGeometries,scene,canvasTexture,trunkScan,streetPack,lod,day}){
 /** Meshes that decals.js puts stickers on. */
 const metalwork=[]
 /** Light sources for dallas/lamps.js. @type {import('./lamps.js').Lamp[]} */
 const lights=[]
 // Street furniture, merged per material: lamps along the street, globe lamps in the park.
 // The heads only glow (bloom picks them up); in the evening dallas/lamps.js lights the ground.
 {
  const dark=[],glow=[]
  const streetLamp=(a,b,dir)=>{
   const [x,z]=roadPoint(a,b),[x1,z1]=roadPoint(a,b+dir),ax=x1-x,az=z1-z,turn=-Math.atan2(az,ax)
   dark.push(new T.CylinderGeometry(.06,.1,7,10).translate(x,H+3.5,z),new T.CylinderGeometry(.15,.18,.5,10).translate(x,H+.25,z))
   dark.push(new T.BoxGeometry(1.8,.07,.07).rotateZ(.12).rotateY(turn).translate(x+ax*.9,H+7.05,z+az*.9))
   dark.push(new T.BoxGeometry(.72,.1,.28).rotateY(turn).translate(x+ax*2,H+7.16,z+az*2))
   glow.push(new T.BoxGeometry(.52,.03,.2).rotateY(turn).translate(x+ax*2,H+7.1,z+az*2))
   lights.push({x:x+ax*2,y:H+7.05,z:z+az*2,power:165,range:21,down:1})
  }
  for(let a=-36;a<=36;a+=18){streetLamp(a+4.5,2.0,1);streetLamp(a-4.5,12.2,-1)}
  const globeLamp=(s,n)=>{
   if(pathDist(...toWorld(s,n))<.5)return
   const [x,z]=toWorld(s,n),y=surf(x,z).y
   canopyShade(x,z,.56,.82)
   dark.push(new T.CylinderGeometry(.045,.06,3.1,10).translate(x,y+1.55,z),new T.CylinderGeometry(.11,.14,.35,10).translate(x,y+.17,z))
   dark.push(new T.CylinderGeometry(.1,.07,.12,10).translate(x,y+3.15,z),new T.ConeGeometry(.16,.12,10).translate(x,y+3.68,z))
   glow.push(new T.SphereGeometry(.21,14,10).translate(x,y+3.42,z))
   lights.push({x,y:y+3.42,z,power:40,range:17,down:0})
  }
  for(const [s,n] of [[SB+2.2,5.6],[SB+2.2,-5.6],[SB+11,6.5],[SB+11,-6.5],[SB+21,8],[SB+21,-8]])globeLamp(s,n)
  metalwork.push(add(mergeGeometries(dark),new T.MeshStandardMaterial({color:0x1d2326,metalness:.6,roughness:.45})))
  add(mergeGeometries(glow),new T.MeshBasicMaterial({color:day.colour(day.lampGlass)}),false)
 }
 // Scanned street furniture from the model pack (one shared material, see lod.js).
 {
  const {models}=streetPack,up=new T.Vector3(0,1,0)
  let seed=911
  const r=()=>(seed=seed*16807%2147483647)/2147483647
  const put=(name,x,y,z,turn,limits,size=1,color=null)=>lod.place(models[name],
   new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromAxisAngle(up,turn),new T.Vector3(size,size,size)),{limits,color})
  const near=[6,18,130]
  const bench=(x,y,z,fx,fz)=>{canopyShade(x,z,1.35,.67);put('bench',x,y,z,Math.atan2(fx,fz),near,.82)}
  const bin=(x,y,z)=>{canopyShade(x,z,.5,.6);put(r()<.5?'bin':'binrust',x,y,z,r()*2*PI,near,.98)}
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
  const [o,e,q]=[roadPoint(0,0),roadPoint(1,0),roadPoint(0,1)]
  const along=Math.atan2(-(e[1]-o[1]),e[0]-o[0]),across=Math.atan2(-(q[1]-o[1]),q[0]-o[0])
  // Hydrants stand by the kerb, the telephone/power cabinets against the lots behind.
  for(const [a,b] of [[-20.8,12.1],[23.4,12.1],[-30,2.35]]){const [x,z]=roadPoint(a,b);put('hydrant',x,H,z,across+(b>7?PI:0),[5,14,90])}
  for(const [a,b] of [[-9.2,13.9],[31.4,13.9]]){const [x,z]=roadPoint(a,b);put('cabinet',x,H,z,Math.atan2(o[0]-q[0],o[1]-q[1]),near)}
  // Power line on the far pavement: wooden poles, two circuits on their insulators. The end
  // poles stand beyond the paved street so the wires leave the scene naturally.
  const line=[-60,-33,-6,21,48],wire=[]
  const ground=(x,z,a)=>abs(a)<45?H:hillY(x,z)
  const at=(a,offset,height)=>{const [x,z]=roadPoint(a,13.05),[ox,oz]=[q[0]-o[0],q[1]-o[1]];return new T.Vector3(x+ox*offset,ground(x,z,a)+height,z+oz*offset)}
  line.forEach((a,i)=>{
   const [x,z]=roadPoint(a,13.05)
   put(i%2?'pole':'poleplain',x,ground(x,z,a)-.05,z,across,[13,40,500])
   if(!i)return
   for(const [offset,height,sag] of [[-.73,9.3,.62],[.73,9.3,.56],[-.32,7.52,.78],[.32,7.52,.84]]){
    const p0=at(line[i-1],offset,height),p2=at(a,offset,height),mid=p0.clone().lerp(p2,.5)
    mid.y-=sag*2
    wire.push(new T.TubeGeometry(new T.QuadraticBezierCurve3(p0,mid,p2),16,.011,4,false))
   }
  })
  {
   const [x,z]=toWorld(-12.2,-12)
   put('pole',x,surf(x,z).y-.05,z,along,[13,40,500])
  }
  add(mergeGeometries(wire),new T.MeshStandardMaterial({color:0x1d1e1f,roughness:.7}),false)
 }
 const pole=new T.MeshStandardMaterial({color:0x7d8287,metalness:.5,roughness:.5})
 function place(ps,pn,build){
  const g=new T.Group(),[x,z]=toWorld(ps,pn)
  g.position.set(x,H,z);g.rotation.y=-phi(ps)
  build(g);scene.add(g)
  g.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true})
  return g
 }
 const part=(g,geo,mat,x,y,z)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m}
 const oldLamp=place(-2,-3.4,g=>{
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
 const lettering=new T.MeshStandardMaterial({map:parkSign,bumpMap:trunkScan.map,bumpScale:.00085,roughness:.65,emissiveMap:parkSign,emissive:0x57534c,emissiveIntensity:day.signs})
 place(1.3,6.65,g=>{
  g.position.y=surf(g.position.x,g.position.z).y
  g.rotation.y-=.14
  for(const z of [-1.52,1.52])part(g,new T.BoxGeometry(.19,2.65,.19),timber,0,.94,z)
  part(g,new T.BoxGeometry(.23,1.53,3.98),timber,0,1.32,0)
  for(const side of [-1,1])part(g,new T.PlaneGeometry(3.84,1.44),lettering,side*.117,1.32,0).rotation.y=side*PI/2
 })
 // Traffic signs to the US standard (MUTCD): printed aluminium plates on perforated square
 // posts. One texture for all faces; the sheeting stays readable in shade like retroreflective film.
 {
  const round=(g,x,y,w,h,r)=>{g.beginPath();g.roundRect(x,y,w,h,r)}
  const faces=canvasTexture(1024,1024,(g,w,h)=>{
   g.fillStyle='#9a9c9b';g.fillRect(0,0,w,h);g.textAlign='center'
   const plate=(x,y,pw,ph,fill,edge,inset=9)=>{g.fillStyle=fill;g.fillRect(x,y,pw,ph);g.strokeStyle=edge;g.lineWidth=7;round(g,x+inset,y+inset,pw-inset*2,ph-inset*2,24);g.stroke()}
   const text=(t,x,y,size,fill,face='Arial Narrow, Arial',weight=700)=>{g.fillStyle=fill;g.font=weight+' '+size+'px '+face;g.fillText(t,x,y)}
   plate(0,0,400,500,'#eceae2','#17181a')
   text('SPEED',200,118,96,'#17181a');text('LIMIT',200,210,96,'#17181a');text('25',200,440,238,'#17181a')
   plate(412,0,400,500,'#eceae2','#a32a25')
   text('NO',612,120,112,'#a32a25');text('PARKING',612,212,86,'#a32a25');text('10 PM',612,300,66,'#a32a25');text('TO 6 AM',612,366,66,'#a32a25')
   g.fillStyle='#a32a25';g.fillRect(500,420,224,14);for(const [tip,d] of [[482,1],[742,-1]]){g.beginPath();g.moveTo(tip,427);g.lineTo(tip+d*42,401);g.lineTo(tip+d*42,453);g.fill()}
   plate(0,512,1024,196,'#1d5c40','#e9ece4')
   text('Dallas St',470,650,132,'#eef0e9','Arial',700);text('8800',860,592,54,'#eef0e9');g.fillStyle='#eef0e9';g.fillRect(812,614,96,10)
   // grime: run-off below the bolts, dust at the edges, a few scratches and a sticker
   let state=77;const r=()=>(state=state*16807%2147483647)/2147483647
   for(let i=0;i<220;i++){g.fillStyle=`rgba(70,58,44,${.02+.05*r()})`;g.fillRect(r()*w,r()*708,1+r()*3,20+r()*110)}
   for(let i=0;i<60;i++){g.strokeStyle=`rgba(235,235,230,${.1+.25*r()})`;g.lineWidth=1;g.beginPath();const x=r()*w,y=r()*708;g.moveTo(x,y);g.lineTo(x+r()*50-25,y+r()*50-25);g.stroke()}
   for(const [x,y] of [[200,34],[200,468],[612,34],[612,468]]){g.fillStyle='#777a7a';g.beginPath();g.arc(x,y,9,0,7);g.fill();g.fillStyle='#3c3e3e';g.fillRect(x-4,y-1,8,3)}
   g.fillStyle='#d8b13a';g.save();g.translate(700,470);g.rotate(-.2);g.fillRect(-30,-14,60,28);g.fillStyle='#222';g.font='900 19px Arial';g.fillText('AO 98',0,7);g.restore()
   // post: galvanized steel with holes every inch, tiled from the lower left corner
   g.fillStyle='#8b8f90';g.fillRect(0,720,64,304)
   for(let y=736;y<1024;y+=32){g.fillStyle='#1b1c1c';g.beginPath();g.arc(32,y,8,0,7);g.fill()}
  })
  faces.wrapS=faces.wrapT=T.ClampToEdgeWrapping
  const plates=[],posts=[]
  /** plate w x h metres showing the given pixel rectangle; the back shows bare aluminium */
  const plate=(w,h,[px,py,pw,ph],radius)=>{
   const s=new T.Shape(),x=w/2,y=h/2,k=radius
   s.moveTo(-x+k,-y);s.lineTo(x-k,-y);s.quadraticCurveTo(x,-y,x,-y+k);s.lineTo(x,y-k);s.quadraticCurveTo(x,y,x-k,y);s.lineTo(-x+k,y);s.quadraticCurveTo(-x,y,-x,y-k);s.lineTo(-x,-y+k);s.quadraticCurveTo(-x,-y,-x+k,-y)
   const g=new T.ExtrudeGeometry(s,{depth:.003,bevelEnabled:false,curveSegments:4}),{position:p,normal:n,uv}=g.attributes
   for(let i=0;i<p.count;i++)n.getZ(i)>.5?uv.setXY(i,(px+(p.getX(i)/w+.5)*pw)/1024,1-(py+(.5-p.getY(i)/h)*ph)/1024):uv.setXY(i,.9,.1)
   return g
  }
  const post=(m,height)=>{
   for(let y=0;y<height;y+=.24){
    const part=min(.24,height-y),g=new T.BoxGeometry(.045,part,.045).toNonIndexed(),uv=g.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setXY(i,(2+uv.getX(i)*60)/1024,(uv.getY(i)*part/.24*296+4)/1024)
    // Clear of the plate: a few millimetres would shimmer in the distance.
    posts.push(g.translate(0,y+part/2,-.06).applyMatrix4(m))
   }
  }
  const stand=(x,y,z,turn,lean=.012)=>new T.Matrix4().makeRotationY(turn).multiply(new T.Matrix4().makeRotationZ(lean)).setPosition(x,y,z)
  const e0=roadPoint(0,0),e1=roadPoint(1,0),along=Math.atan2(e1[0]-e0[0],e1[1]-e0[1])
  const SPEED=[0,0,400,500],PARKING=[412,0,400,500],NAME=[0,512,1024,196]
  for(const [a,b,face,turn] of [[27,2.45,SPEED,along],[-26,12.0,SPEED,along+PI],[-11.5,2.45,PARKING,along+PI/2],[15,2.45,PARKING,along+PI/2]]){
   const [x,z]=roadPoint(a,b),m=stand(x,H,z,turn,.02*sin(a))
   post(m,2.85)
   plates.push(plate(.61,.762,face,.04).translate(0,2.44,0).applyMatrix4(m))
  }
  {
   // the notice at the head of the stairs, readable from the street
   const [x,z]=toWorld(-1.6,3.15),m=stand(x,H,z,-phi(-1.6)-PI/2)
   post(m,3)
   plates.push(plate(.46,.61,PARKING,.03).translate(0,2.35,0).applyMatrix4(m))
   for(const side of [0,PI])plates.push(plate(.92,.176,NAME,.012).translate(0,3.1,.002).rotateY(side).translate(0,0,-.06).applyMatrix4(m))
  }
  const film=new T.MeshStandardMaterial({map:faces,roughness:.42,metalness:.1,emissive:0xffffff,emissiveMap:faces,emissiveIntensity:.035*day.signs})
  metalwork.push(add(mergeGeometries(plates),film),add(mergeGeometries(posts),new T.MeshStandardMaterial({map:faces,roughness:.5,metalness:.55})))
 }
 metalwork.push(oldLamp.children[0])
 return {metalwork,lights}
}
