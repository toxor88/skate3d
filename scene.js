import * as T from 'three'
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {stoneMaterial as defaultStone} from './materials.js'

export function grain(){
 const data=new Uint8Array(512*512)
 crypto.getRandomValues(data.subarray(0,65536))
 for(let i=65536;i<data.length;i+=65536)crypto.getRandomValues(data.subarray(i,i+65536))
 const t=new T.DataTexture(data,512,512,T.RedFormat)
 t.wrapS=t.wrapT=T.RepeatWrapping
 t.magFilter=T.LinearFilter
 t.minFilter=T.LinearMipMapLinearFilter
 t.generateMipmaps=true
 t.needsUpdate=true
 return t
}
const palette={Shell:[0x28292b,.42],Cuff:[0x212327,.37],Frame:[0x303134,.49],Strap:[0x303033,.52],Metal:[0xb6b8bc,.22,.93],Liner:[0x343338,.95],Laces:[0xeee9dd,.81],Wheel_Urethane:[0xe6dfcb,.42],Wheel_Core:[0x171719,.29]}
const materials={},noise=grain()
noise.repeat.set(6,6)
function finish(m){
 if(!m.isMesh)return
 if(m.name.startsWith('UCX')){m.visible=false;return}
 m.castShadow=m.receiveShadow=true
 function surface(old){
 const name=old.name.replace('M_Aeon_','')
 const [color,roughness,metalness=0]=palette[name]
 return materials[name]??=new T.MeshStandardMaterial({name,color,roughness,metalness,bumpMap:noise,bumpScale:roughness>.7?.00021:.000025})
 }
 m.material=Array.isArray(m.material)?m.material.map(surface):surface(m.material)
 compactGroups(m.geometry)
}
// The FBX splits each mesh into hundreds of tiny material runs, and every run is a draw
// call. Reorder the triangles so each material is one contiguous group.
function compactGroups(g){
 if(g.groups.length<2)return
 const index=g.index?.array,runs=new Map()
 let total=0
 for(const {start,count,materialIndex} of g.groups){
  if(!runs.has(materialIndex))runs.set(materialIndex,[])
  runs.get(materialIndex).push([start,count])
  total+=count
 }
 const out=new Uint32Array(total),groups=[]
 let o=0
 for(const [materialIndex,list] of [...runs].sort((a,b)=>a[0]-b[0])){
  const start=o
  for(const [from,count] of list)for(let i=from;i<from+count;i++)out[o++]=index?index[i]:i
  groups.push({start,count:o-start,materialIndex})
 }
 g.setIndex(new T.BufferAttribute(out,1))
 g.groups=groups
}
const c=document.createElement('canvas')
c.width=c.height=128
const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64)
g.addColorStop(0,'black')
g.addColorStop(1,'transparent')
ctx.fillStyle=g
ctx.fillRect(0,0,128,128)
const map=new T.CanvasTexture(c)
function contact(parent,x,z,w,d,opacity){
 const s=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map,transparent:true,opacity,depthWrite:false}))
 s.rotation.x=-Math.PI/2
 s.position.set(x,.00005,z)
 parent.add(s)
}
export async function loadSkates(){
 const loader=new FBXLoader()
 const [right,left,wheel]=await Promise.all(['Body_R','Body_L','Wheel'].map(n=>loader.loadAsync('SM_Aeon60_'+n+'.fbx')))
 wheel.traverse(finish)
 for(const body of [right,left]){
 body.traverse(finish)
 body.updateMatrixWorld()
 const sockets=[]
 body.traverse(o=>{if(o.name.startsWith('SOCKET_Wheel'))sockets.push(o.getWorldPosition(new T.Vector3()))})
 for(const p of sockets){
 const w=wheel.clone()
 w.position.copy(p)
 w.userData.wheel=true
 body.add(w)
 contact(body,p.x,p.z,.048,.045,.85)
 }
 contact(body,0,0,.49,.19,.49)
 
 }
 return [right,left]
}

// Plaça dels Àngels. Coordinates in metres, +X towards the museum.
export function buildPlaza(scene,spots,surfaces,stoneMaterial=defaultStone){
 const PI=Math.PI
 const groups=new Map()
 const mat=(color,roughness=.8,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness})
 const white=stoneMaterial(surfaces.ceramic,'panel'),trim=mat(0xbabeba),shade=mat(0x73797b),dark=mat(0x212831),iron=mat(0x363639,.44,.55)
 const granite=stoneMaterial(surfaces.rock,'granite')
 const slab=stoneMaterial(surfaces.floor,'deck')
 const cube=new T.BoxGeometry()
 const transform=new T.Object3D()
 function box(x,y,z,w,h,d,m,ry=0,rx=0,rz=0){
  if(!groups.has(m))groups.set(m,[])
  transform.position.set(x,y,z)
  transform.scale.set(w,h,d)
  transform.rotation.set(rx,ry,rz,'YXZ')
  transform.updateMatrix()
  groups.get(m).push(transform.matrix.clone())
 }
 function add(geo,m,x,y,z){
  const mesh=new T.Mesh(geo,m)
  mesh.position.set(x,y,z)
  scene.add(mesh)
  return mesh
 }
 function texture(w,h,draw){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  draw(c.getContext('2d'),w,h)
  const t=new T.CanvasTexture(c)
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=8
  return t
 }
 function sign(x,y,z,w,h,map,angle=-PI/2){
  add(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}),x,y,z).rotation.y=angle
 }
 function wornBlock(x,z,w,h,d){
  const material=stoneMaterial(surfaces.rock,'ledge',new T.Vector3(w/2,h/2,d/2))
  const mesh=add(new RoundedBoxGeometry(w,h,d,3,.011),material,x,h/2,z)
  mesh.castShadow=mesh.receiveShadow=true
 }
 // Terrace, four oversize steps and an adjoining sloped route.
 box(32,.42,0,12,.84,46,granite)
 const deck=add(new T.PlaneGeometry(12,46),slab,32,.841,0)
 deck.rotation.x=-PI/2;deck.receiveShadow=true;slab.polygonOffset=true;slab.polygonOffsetFactor=-1
 for(let i=0;i<4;i++){
  const h=.21*(i+1),x=23.55+i*.7
  wornBlock(x,0,.7,h,10)

 }
 const ramp=add(new T.BoxGeometry(Math.hypot(8,.84),.1,6),stoneMaterial(surfaces.rock,'ramp'),22,.37,11)
 ramp.rotation.z=Math.atan(.84/8);ramp.receiveShadow=true
 for(const z of [8,14]){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([18,0,z,26,0,z,26,.84,z],3))
  if(T.WebGPURenderer)g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1],2))
  g.computeVertexNormals()
  const side=granite.clone();side.side=T.DoubleSide
  add(g,side,0,0,0)
 }
 for(const o of spots){
  const {start,end,z,h,width}=o
  if(o.rail)continue
  const length=end-start,mid=(end+start)/2
  wornBlock(mid,z+width/2,length,h,width)

  box(mid,.026,z+width/2,length+.002,.052,width+.006,dark)
 }
 // Meier's white volumes, curved drum and glazed ramp gallery.
 box(43,9,0,12,18,70,white)
 box(38,7,-21,6,14,18,white)
 box(39,9,21,6,18,16,white)
 box(38,15,0,5,4,30,white)
 const glass=texture(2048,1024,(c,w,h)=>{
  const grad=c.createLinearGradient(0,0,0,h)
  grad.addColorStop(0,'#83a7bd');grad.addColorStop(.55,'#456776');grad.addColorStop(1,'#192a35')
  c.fillStyle=grad;c.fillRect(0,0,w,h)
  for(let i=0;i<20;i++){
   const y=380+90*Math.sin(i*37)
   c.fillStyle='rgba(225,190,154,.16)';c.fillRect(i*105,y,104,h-y)
   c.fillStyle='#18252c33'
   for(let j=0;j<5;j++)c.fillRect(i*105+24,y+22+j*90,42,55)
  }
  for(let y=0;y<h;y+=320){
   c.fillStyle='#13202c88';c.fillRect(0,y,w,28)
   for(let i=0;i<16;i++){
    c.fillStyle='rgba(240,250,255,'+(.03+.06*Math.sin(i*35+y))+')'
    c.fillRect(i*128,y,126,316)
   }
  }
  for(let i=0;i<3;i++){
   c.save();c.translate(0,1000-i*308);c.rotate(-.128)
   c.fillStyle='#c1cace';c.fillRect(0,0,w+30,28)
   c.fillStyle='#13212b';c.fillRect(0,28,w+30,24)
   c.fillStyle='#c3ced4';c.fillRect(0,-63,w+30,5)
   c.fillStyle='#43556585';c.fillRect(0,-48,w+30,38)
   for(let x=0;x<w;x+=105)c.fillRect(x,-63,4,67)
   c.restore()
  }
 })
 const windowGlass=new T.MeshStandardMaterial({color:0x4a5a63,roughness:.22,metalness:.85,envMapIntensity:.68})
 const doors=new T.MeshStandardMaterial({color:0x819594,roughness:.14,metalness:.75,envMapIntensity:1.6})
 const rollDoor=new T.MeshStandardMaterial({...surfaces.shop,color:0xaaa79f,roughness:.69})
 const glazing=new T.MeshStandardMaterial({map:glass,metalness:.68,roughness:.095,envMapIntensity:1.55})
 const facade=add(new T.PlaneGeometry(31,13.2),glazing,35.32,7.36,0)
 facade.rotation.y=-PI/2
 facade.receiveShadow=true
 facade.userData.windows=[windowGlass,doors]
 for(let z=-15.5;z<=15.6;z+=1.55)box(35.19,7.4,z,.24,13.3,.065,trim)
 for(let y=1;y<14;y+=1.65)box(35.1,y,0,.21,.068,31.2,trim)
 for(const z of [-14,-8,0,8,14])box(34.84,7.42,z,.39,13.3,.39,white)
 box(34.7,14.2,0,2.4,.46,33,white)
 box(34.7,13.94,0,2.4,.065,33,shade)
 for(let i=0;i<6;i++)box(34.8,14.8+i*.32,0,.4,.13,32,white)
 for(let i=0;i<3;i++)box(33.9,10.7+i*.42,-5,1.9,.13,16,white)
 for(let z=-13;z<=3;z+=4)box(33,11.1,z,.1,1.4,.1,trim)
 box(34.3,2.54,-2,1.62,3.4,8,doors)
 for(const y of [1,2.18,3.66])box(33.435,y,-2,.07,.045,8,trim)
 for(let z=-5.85;z<=1.6;z+=1.33)box(33.361,1.98,z,.045,.67,.033,trim)

 box(32.9,4.36,-2,4.5,.23,10,white)
 for(let j=0;j<5;j++)box(30.72,4.27+j*.04,-2,.15,.014,10,trim)
 box(32.9,4.22,-2,4.5,.04,10,shade)
 for(const z of [-6.5,2.5])box(31.3,2.5,z,.12,3.5,.12,iron)
 add(new T.CylinderGeometry(4.6,4.6,16.3,64),white,37,8.15,15.2)
 for(let i=1;i<=12;i++)add(new T.CylinderGeometry(4.61,4.61,.026,64),trim,37,i*1.25,15.2)
 for(let i=0;i<11;i++)box(34.93,1.25*i,-22,.085,.023,14,trim)
 for(let i=-28;i<-16;i+=1.5)box(34.93,7,i,.08,14,.02,trim)
 box(34.8,5.1,-22,.45,1.6,13,dark)
 for(let i=-28;i<-15;i+=1.5)box(34.51,5.1,i,.16,1.6,.09,white)
 sign(34.85,9,-21.5,11,2.65,texture(1536,370,(c,w,h)=>{
  c.fillStyle='#e1e2db';c.fillRect(0,0,w,h)
  c.fillStyle='#171819';c.font='900 335px Arial';c.fillText('MACBA',32,306)
 }))
 for(const [z,color,label] of [[21,'#e64729','ART'],[24.3,'#20272f','BCN']]){
  sign(35.94,7.8,z,3.1,10.7,texture(384,1320,(c,w,h)=>{
   c.fillStyle=color;c.fillRect(0,0,w,h);c.fillStyle='#fff'
   c.save();c.beginPath();c.rect(0,160,w,320);c.clip()
   for(let j=0;j<20;j++){
    c.strokeStyle=j%3===0?'#141c27':'#e6e2d3'
    c.lineWidth=7;c.beginPath();c.arc(85,300,18*j,0,2*PI);c.stroke()
   }
   c.restore()
   c.font='bold 23px Arial';c.fillText(z===21?'COL·LECCIÓ PERMANENT':'ART CONTEMPORANI',27,544)
   c.fillText('PLAÇA DELS ÀNGELS',27,585)
   c.fillText('BARCELONA',27,620)
   c.font='bold 72px Arial';c.fillText('MACBA',38,104)
   c.translate(300,1240);c.rotate(-PI/2);c.font='bold 241px Arial';c.fillText(label,0,0)
  }))
 }
 // The entry is set back under the canopy. Behind glass, layer the lobby,
 // ceiling lights, ticket desk, door decals and spill light from the street.
 const lobby=texture(1536,640,(c,w,h)=>{
  const rect=(color,x,y,a,b)=>{c.fillStyle=color;c.fillRect(x,y,a,b)}
  const grad=c.createLinearGradient(0,0,0,h)
  for(const [t,col] of [[0,'#1b2020'],[.32,'#b3b0a1'],[.78,'#65625a'],[1,'#383d40']])grad.addColorStop(t,col)
  rect(grad,0,0,w,h)
  for(let i=0;i<8;i++){
   rect('#303836',i*193,182,154,308)
   rect('#626962',i*193+6,194,139,282)
   rect('#273333',i*193+47,194,5,282)
  }
  rect('#aea393',316,228,527,268)
  rect('#d0cfc4',316,229,527,53)
  rect('#4b4746',396,386,360,114)
  rect('#e4ded1',392,381,372,12)
  rect('#b35036',984,212,90,241)
  c.fillStyle='#f9ede2';c.font='bold 30px Arial'
  c.fillText('INFORMACIÓ',458,335)
  for(const x of [180,870,1250]){
   rect('#c9c8b9',x,78,40,459)
   rect('#73766e',x,78,11,459)
  }
  for(let i=0;i<4;i++){
   for(let j=0;j<7;j++){
    const x=(j-3)*(275-i*40)+w/2,y=35+33*i
    c.shadowColor='#fff5cd';c.shadowBlur=23
    rect('#fff4d5',x-24,y,64,5)
    c.shadowBlur=0
   }
  }
  rect('#25384166',0,0,w,h)
  for(let x=0;x<w;x+=256){
   rect('#cfdcd854',x+3,4,243,628)
   rect('#242e32',x,0,7,h)
   rect('#222b30',x+3,579,249,36)
   rect('#eceae4a0',x+24,363,200,7)
   c.font='900 22px Arial';c.fillStyle='#e7e8e1'
   c.fillText('MACBA',87+x,344)
  }
 })
 const entrance=new T.MeshStandardMaterial({map:lobby,roughness:.16,metalness:.45,emissiveMap:lobby,emissive:0xc2dad7,emissiveIntensity:.24,envMapIntensity:1.04})
 facade.userData.windows.push(entrance)
 const entry=add(new T.PlaneGeometry(7.98,3.38),entrance,33.48,2.54,-2)
 entry.rotation.y=-PI/2
 entry.receiveShadow=true
 const aluminium=mat(0xb9c0c5,.32,.58)
 const doorSeal=mat(0x1d282c)
 for(let z=-6;z<2.1;z+=8/6){
  box(33.452,2.52,z,.053,3.36,.096,doorSeal)
  box(33.414,2.52,z,.037,3.36,.047,aluminium)
 }
 for(let z=-6.1;z<=2.1;z+=.52)box(31.95,4.163,z,2.42,.09,.052,aluminium)
 for(const z of [-6.5,2.5]){
  box(31.3,.96,z,.25,.24,.25,iron)
  box(31.3,4.1,z,.23,.26,.23,trim)
 }
 for(let z=-15.5;z<=15.6;z+=1.55){
  box(35.051,7.4,z,.026,13.3,.029,shade)
  for(let y=1;y<14;y+=1.65)box(34.953,y,z,.18,.103,.096,aluminium)
 }
 // Panel joints on the curved gallery and the glazed clerestory.
 for(let i=0;i<13;i++){
  const a=-1.52+i*.25
  box(37-4.602*Math.cos(a),8.35,15.2+4.602*Math.sin(a),.018,15.85,.016,trim,a)
 }
 for(let i=0;i<9;i++){
  const z=-27.55+i*1.41
  box(34.548,5.08,z,.06,1.44,1.36,windowGlass)
  box(34.45,4.33,z,.48,.06,1.41,trim)
 }
 const charcoal=mat(0x242b2c,.51,.3)
 const textStrip=texture(2048,128,(c,w,h)=>{
  c.fillStyle='#222b2e';c.fillRect(0,0,w,h)
  c.font='bold 53px Arial';c.fillStyle='#f7f6f0'
  c.fillText('MACBA',52,80)
  c.font='45px Arial'
  c.fillText('Museu d’Art Contemporani de Barcelona',390,80)
  c.font='bold 44px Arial';c.fillText('ENTRADA   ↓',1685,80)
 })
 box(30.63,4.36,-2,.12,.52,8.35,charcoal)
 sign(30.56,4.36,-2,8.32,.52,textStrip)
 const visitorPanel=texture(512,1024,(c,w,h)=>{
  c.fillStyle='#202326';c.fillRect(0,0,w,h)
  c.fillStyle='#f6f3eb';c.font='900 94px Arial';c.fillText('MACBA',34,120)
  for(const [i,t] of ['Exposicions','Activitats','Arxiu','Biblioteca','Botiga'].entries()){
   const y=275+i*104
   c.fillRect(39,y-62,432,2)
   c.font='bold 41px Arial';c.fillText(t,40,y);c.fillText(i<2?'↑':'→',411,y)
  }
  c.fillStyle='#ee522f';c.fillRect(0,886,w,138)
  c.fillStyle='#fff';c.font='bold 44px Arial';c.fillText('Informació',42,968)
 })
 for(const z of [-8,4]){
  box(32.38,1.98,z,.2,2.32,1.16,charcoal)
  sign(32.272,1.98,z,1.14,2.28,visitorPanel)
 }
 // Original exhibition graphics on shallow, framed light boxes.
 for(const [i,title] of ['GEST','FORMA','ESPAI'].entries()){
  const z=-24.65+3.03*i
  box(34.83,2.74,z,.28,2.97,2.13,iron)
  const art=texture(512,768,(c,w,h)=>{
   c.fillStyle=['#a54027','#232c36','#c3a25d'][i];c.fillRect(0,0,w,h)
   c.fillStyle='#f1eddd';c.font='bold 34px Arial';c.fillText('MACBA',32,60)
   c.save();c.beginPath();c.rect(25,112,462,408);c.clip()
   c.translate(239,302);c.rotate(-.43-.45*i)
   for(let k=-8;k<10;k++){
    c.fillStyle=k%2?'#15191e':'#f3eddb'
    c.fillRect(-240+38*k,Math.sin(k*.5)*130-190,30,380)
   }
   c.restore()
   c.fillStyle='#f4eee0';c.font='bold 117px Arial';c.fillText(title,25,655)
   c.font='26px Arial';c.fillText('COL·LECCIÓ  /  0'+(i+1),32,722)
  })
  sign(34.68,2.74,z,2.04,2.89,art)
 }

 // Raval blocks: recessed shutters, projecting balconies and rooflines.
 const walls=[0xc3a17f,0xcca789,0xb67d5f,0xe2ceb1,0xcabda6,0xc7946b].map(c=>{
  const m=stoneMaterial(surfaces.stucco,'wall')
  m.color.setHex(c)
  return m
 })
 const shutters=[0x2d4640,0x565046,0x394751].map(c=>mat(c))
 for(const m of shutters){m.map=surfaces.wood;m.color.multiplyScalar(2.4)}
 const stoneTrim=mat(0xd0bea4)
 // Warm shop interiors behind the glazing. Three layouts share their textures
 // between units. The exterior handles, reveal and sill sit in front of them.
 const rng=(()=>{let value=8973;return ()=>((value=value*48271%2147483647)/2147483647)})()
 function displayWindow(style){
  const image=texture(768,768,(c,w,h)=>{
   const fill=(color,x,y,a,b)=>{c.fillStyle=color;c.fillRect(x,y,a,b)}
   const grad=c.createLinearGradient(0,0,0,h)
   grad.addColorStop(0,'#1c1c19');grad.addColorStop(.45,'#94755b');grad.addColorStop(.8,'#553e2b');grad.addColorStop(1,'#282421')
   fill(grad,0,0,w,h)
   for(let j=0;j<3;j++){
    const x=86+222*j
    fill('#312c25',x,170,194,365)
    for(let i=0;i<5;i++){
     const y=233+66*i
     let dx=x+8
     while(dx<x+174){
      const size=5+23*rng(),height=14+rng()*39
      const color=['#b77344','#987154','#fcd995','#685441','#ede1c5','#4f655a','#825140'][Math.floor(rng()*7)]
      if(style===0){
       fill(color,dx,y-height,size,height)
       fill('#44342780',dx+1,y-height+6,size-1,4)
      }else if(style===1){
       fill(color,dx,y-height*.76,size,height*.76)
       fill(color,dx+size*.3,y-height,size*.4,height*.5)
       fill('#f0d7b8',dx,y-height*.52,size,height*.28)
      }else{
       fill(color,dx,y-height*.53,size,height*.53)
       fill('#ecd8b9',dx,y-height*.56,size,3)
      }
      dx+=size+2+style*6
     }
     fill('#765944',x,y,194,7)
     fill('#221811',x,y+7,194,5)
    }
   }
   for(let x=103;x<768;x+=274){
    const glow=c.createRadialGradient(x,148,5,x,148,130)
    glow.addColorStop(0,'#fff5ceba');glow.addColorStop(1,'#ee9d4400')
    fill(glow,x-130,0,260,282)
    fill('#191917',x-2,0,4,125);fill('#473729',x-33,107,66,34)
    fill('#fff2c8',x-30,141,60,8)
   }
   fill('#37281f',62,509,610,140)
   fill('#af9069',52,508,630,12)
   for(let i=0;i<45;i++)fill('#231c18',66+i*13,521,3,121)
   const mask=c.createRadialGradient(372,320,119,380,384,445)
   mask.addColorStop(0,'#14171822');mask.addColorStop(1,'#101416db')
   fill(mask,0,0,w,h)
   c.globalAlpha=.25
   for(let i=0;i<1000;i++)fill('#dedcd8',rng()*w,rng()*h,1,1+rng()*10)
  })
  const m=new T.MeshStandardMaterial({map:image,color:0x95816f,metalness:.28,roughness:.2,
   emissiveMap:image,emissive:0xffe6ca,emissiveIntensity:.42,envMapIntensity:.48})
  facade.userData.windows.push(m)
  return m
 }
 const displays=[0,1,2].map(displayWindow)
 const lintel=mat(0x675747),brass=mat(0xa1865f,.34,.57)
 const blind=texture(512,512,(c,w,h)=>{
  const grad=c.createLinearGradient(0,0,w,0)
  for(let i=0;i<=24;i++)grad.addColorStop(i/24,i%2?'#a29a8d':'#d7cdb5')
  c.fillStyle=grad;c.fillRect(0,0,w,h)
  c.fillStyle='#594a3990';c.fillRect(0,0,w,38)
  c.fillStyle='#504c4655';c.fillRect(w*.41,0,w*.16,h)
  c.fillStyle='#3c343087';c.fillRect(0,h-50,w,50)
 })
 const curtain=new T.MeshStandardMaterial({map:blind,metalness:.27,roughness:.35,color:0x918a7f})
 facade.userData.windows.push(curtain)
 const shutterBox=mat(0x9e9c92),linen=mat(0xdbdacd),clay=mat(0xa1644d)
 // Varied conduits, moulded doorposts and transoms at pedestrian height.
 function shopBay(part,u,index,k){
  const closed=(index+k)%4===0
  part(u,1.49,.12,3.1,2.98,.16,closed?rollDoor:displays[(index+k)%3])
  for(const sign of [-1,1]){
   part(u+sign*1.593,1.56,.19,.16,3.12,.34,stoneTrim)
   part(u+sign*1.46,1.5,.235,.08,3,.1,iron)
   part(u+sign*1.596,.24,.21,.23,.48,.41,lintel)
   part(u+sign*1.596,3.015,.24,.25,.19,.46,stoneTrim)
  }
  part(u,.11,.25,3.02,.22,.35,iron)
  part(u,.025,.42,3.1,.05,.36,stoneTrim)
  if(!closed){
   part(u,2.35,.245,3.0,.07,.095,iron)
   const split=(k%2?1:-1)*.52
   part(u+split,1.24,.245,.07,2.27,.1,iron)
   part(u+split*1.34,1.05,.34,.032,.64,.04,brass)
   for(const y of [.76,1.34])part(u+split*1.34,y,.3,.036,.034,.1,brass)
   part(u-split,.32,.28,1.82,.24,.14,lintel)
  }else{
   part(u,2.96,.28,3.08,.22,.32,shutterBox)
   part(u,.24,.265,2.85,.074,.09,iron)
  }
 }

 function block(x,z,angle,n,index){
  const levels=4+index%3,w=11.8
  function part(u,y,v,a,b,d,m){
   box(x+u*Math.cos(angle)+v*Math.sin(angle),y,z-u*Math.sin(angle)+v*Math.cos(angle),a,b,d,m,angle)
  }
  part(0,levels*1.5+2,-4,w,levels*3+4,8,walls[index%6])
  part(0,1.8,.04,w,3.6,.1,shade)
  for(let k=0;k<3;k++){
   shopBay(part,(k-1)*3.8,index,k)
   part((k-1)*3.8,3.2,.3,3.32,.22,.85,k%2?iron:stoneTrim)
  }
  for(let j=0;j<levels;j++){
   const y=5.1+j*3
   for(let k=0;k<n;k++){
    const u=(k-(n-1)/2)*w/n
    part(u,y,.02,1.55,2.28,.13,stoneTrim)
    const alight=rng()<.21
    part(u,y,.11,1.32,2.1,.14,alight?curtain:rng()<.55?windowGlass:doors)
    part(u,y+1.153,.11,1.76,.112,.32,stoneTrim)
    part(u,y+1.24,.10,1.61,.065,.24,lintel)
    part(u,y-.43,.195,1.28,.032,.062,stoneTrim)
    for(const dir of [-1,1]){
     part(u+dir*.704,y,.12,.064,2.19,.15,lintel)
     part(u+dir*.76,y-.33,.51,.035,.045,.73,iron)
     part(u+dir*.79,y-.82,.89,.052,.51,.055,iron)
    }
    part(u,y,.195,.055,2.1,.065,stoneTrim)
    part(u,y+.45,.195,1.28,.05,.065,stoneTrim)
    const open=rng()>.3
    for(const dir of [-1,1])part(u+dir*(open?.82:.33),y,.22,open?.43:.62,2.06,.12,shutters[index%3])
    part(u,y-1.11,.39,2.14,.15,1,stoneTrim)
    part(u,y-.31,.88,2.04,.06,.05,iron)
    part(u,y-.955,.88,2.04,.048,.045,iron)
    part(u,y-1.19,.37,1.89,.064,.86,lintel)
    for(const dir of [-1,1]){
     part(u+dir*.998,y-.68,.51,.028,.76,.032,iron)
     part(u+dir*.998,y-.31,.51,.036,.045,.77,iron)
     part(u+dir*.73,y-1.3,.24,.17,.23,.46,stoneTrim)
    }
    if(open&&rng()<.22){
     const fabric=rng()<.6?linen:clay
     part(u-.4,y-.61,.936,.48,.73,.02,fabric)
     part(u-.4,y-.88,.952,.48,.035,.014,lintel)
     part(u+.22,y-.52,.933,.36,.48,.02,linen)
    }
    if(k===1&&rng()<.45){
     const ac=u+1.46
     part(ac,y+.18,.245,.74,.47,.47,shutterBox)
     for(let r=0;r<7;r++)part(ac-.06,y+.02+r*.05,.492,.5,.019,.016,iron)
     part(ac+.33,y-.07,.182,.033,.58,.041,trim)
    }
    for(let b=-5;b<=5;b++)part(u+b*.2,y-.72,.88,.029,.8,.034,iron)
   }
  }
  for(let i=0;i<3;i++)part(0,3.55+i*.051,.43,w,.021,.039,iron)
  for(const u of [-4.6,-2.62,1.94,4.52]){
   part(u,levels*3+4.83,-.27,.047,1.58,.048,iron)
   part(u,levels*3+4.39,-.27,.09,.13,.09,trim)
  }
  for(const y of [.55,1.13])part(0,levels*3+4+y,-.26,11.44,.038,.037,iron)
  // Drainpipes, sill mouldings and roof details.
  for(const u of [-5.59,5.55]){
   part(u,levels*1.5+2,.28,.09,levels*3+4,.13,iron)
   for(let j=1;j<=levels;j++)part(u,j*3+.4,.28,.13,.09,.16,trim)
  }
  for(const h of [3.58,3.77,levels*3+3.46])part(0,h,.17,11.8,.12,.43,stoneTrim)
  part(2.92,levels*3+5,-1.4,.74,2.5,.85,stoneTrim)
  part(2.92,levels*3+6.32,-1.4,.88,.15,.97,iron)
  part(-1,levels*3+7,-1,.033,5,.05,iron)
  part(-1,levels*3+9,-1,1.6,.035,.05,iron)
  part(0,levels*3+4,.22,w+.15,.32,.65,stoneTrim)
  part(-2,levels*3+4.9,-2,4,1.85,3,walls[index%6])
 }
 for(let i=0;i<5;i++){
  block(-23+i*11.85,-23.8,0,4,i)
  block(26-i*11.85,23.8,PI,4,i+3)
 }
 for(const i of [0,3])block(-30,-18+i*12,PI/2,4,i+1)
 // Stone convent facing the gallery. The masonry is generated once at startup.
 const masonry=texture(2048,1280,(c,w,h)=>{
  c.fillStyle='#857461';c.fillRect(0,0,w,h)
  for(let r=0;r<40;r++)for(let j=-1;j<34;j++){
   c.fillStyle='hsl(35 24% '+(58+6*Math.sin(r*12.1+j*54))+'%)'
   c.fillRect(j*64+r%2*32,r*32,63,31)
  }
  c.globalAlpha=.87
  for(let u=0;u<w;u+=512)for(let v=0;v<h;v+=512)c.drawImage(surfaces.brick.image,u,v,512,512)
  c.globalAlpha=1
  for(const x of [154,402,657,1391,1646,1894]){
   for(const y of [365,805]){
    c.fillStyle='#62584b';c.fillRect(x-58,y-12,116,226)
    c.fillStyle='#292827';c.fillRect(x-42,y,84,196)
    c.fillStyle='#ad9a81';c.fillRect(x-4,y,8,198)
    c.fillRect(x-65,y+199,130,17)
   }
  }
  for(const [radius,color] of [[225,'#655749'],[209,'#d7c9ae'],[182,'#79644d'],[156,'#2b241f']]){
   c.fillStyle=color;c.beginPath();c.arc(1024,944,radius,PI,2*PI);c.fill()
   c.fillRect(1024-radius,944,2*radius,350)
  }
  for(let j=0;j<20;j++){
   c.fillStyle='#49372b';c.fillRect(876+j*15,952,13,328)
  }
  c.save();c.translate(1024,435)
  for(const [r,color] of [[160,'#74604b'],[140,'#d5c7ac'],[125,'#352f28']]){
   c.fillStyle=color;c.beginPath();c.arc(0,0,r,0,2*PI);c.fill()
  }
  c.strokeStyle='#c2b49a';c.lineWidth=9
  for(let j=0;j<12;j++){
   c.rotate(PI/6);c.beginPath();c.ellipse(70,0,53,18,0,0,PI*2);c.stroke()
  }
  c.restore()
 })
 const sandstone=mat(0xb7a58d)
 box(-32,7.5,0,4,15,24,sandstone)
 sign(-29.97,7.5,0,24,15,masonry,PI/2)
 for(const z of [-11.9,-6,-3,3,6,11.9]){
  box(-29.75,7.5,z,.55,15,.58,sandstone)
  box(-29.7,.54,z,.74,1.08,.82,shade)
 }
 for(const y of [6.8,14.8,15.2])box(-29.72,y,0,.85,.23,24.3,sandstone)
 box(-30,16.9,-9,2,3.8,3.8,sandstone)
 box(-28.93,17,-9,.15,2.1,1.1,dark)
 box(-30,18.9,-9,2.4,.28,4.15,sandstone)
 box(-29.5,5.1,0,1.23,.25,5.6,sandstone)
 // Narrow lit shop signs and recessed street-level glazing.
 const shops=['TALLER','LLIBRERIA','CAFÈ','GALERIA','FLORS','BAR RAVAL','FORN','FOTO','PAPERERIA','BODEGA']
 const awnings=[mat(0x9a4933),mat(0x335049),mat(0xdac6a0)]
 for(const side of [-1,1])for(let i=0;i<5;i++){
  const x=side<0?-23+i*11.85:26-i*11.85
  const store=i+(side>0?5:0)
  const fascia=texture(768,96,(ctx,w,h)=>{
   ctx.fillStyle=['#243732','#462e26','#29323b'][i%3];ctx.fillRect(0,0,w,h)
   ctx.fillStyle='#eee3ce';ctx.textAlign='center';ctx.font='600 55px Georgia'
   ctx.fillText(shops[store].split('').join(' '),384,68)
  })
  sign(x,3.42,side*23.02,4.92,.56,fascia,side>0?PI:0)
  for(let j=-1;j<=1;j++){
   const u=x+j*3.8
   box(u,2.68,side*23.54,.036,.58,.08,iron)
   if((i+j)%3===0)continue
   const fabric=awnings[(i+j+3)%3]
   box(u,3,side*22.9,3.55,.09,1.68,fabric,0,-side*.27)
   box(u,2.65,side*22.09,3.55,.23,.06,fabric)
  }
 }
 // Street lamps and soft baked contact shade around the perimeter.
 for(const z of [-20,20])for(const x of [-23,-8,7,22]){
  box(x,3.4,z,.09,6.8,.09,iron)
  box(x,6.8,z,1.8,.1,.16,iron)
  box(x,6.7,z,1.65,.12,.19,trim)
 }
 // Planters stay outside the playable footprint. Instance branches and foliage
 // separately so each tree keeps its silhouette without per-leaf draw calls.
 let seed=9421
 const random=()=>((seed=seed*16807%2147483647)/2147483647)
 const stems=[],leaves=[]
 function branch(base,tip,r){
  const axis=tip.clone().sub(base)
  transform.position.lerpVectors(base,tip,.5)
  transform.scale.set(r,axis.length*1.04,r)
  transform.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize())
  transform.updateMatrix()
  stems.push(transform.matrix.clone())
 }
 function spray(point,size){
  for(let i=0;i<32;i++){
   const a=random()*2*PI,b=random()*2-1,r=size*Math.cbrt(random())
   const rad=r*Math.sqrt(1-b*b)
   transform.position.set(point.x+rad*Math.cos(a),point.y+b*r*.73,point.z+rad*Math.sin(a))
   transform.rotation.set(random()*PI,random()*PI,random()*PI)
   transform.scale.setScalar(size*(.6+.55*random()))
   transform.updateMatrix()
   leaves.push([transform.matrix.clone(),new T.Color().setHSL(.19+random()*.08,.31+random()*.3,.16+.15*random()+b*.055)])
  }
 }
 for(const [x,z,height] of [[-19,-20.3,5.9],[-11,-20.6,6.6],[13,-20.7,6.5],[21,-20.6,5.4],[-19.7,20.5,6.6],[1.5,20.5,5.7],[17,20.4,6.7]]){
  box(x,.34,z,1.58,.68,1.58,granite)
  box(x,.69,z,1.38,.03,1.38,dark)
  const root=new T.Vector3(x,.66,z),fork=new T.Vector3(x+.18,2.4,z-.13)
  branch(root,fork,.17)
  for(let k=0;k<6;k++){
   const a=k*1.047+random()*.65
   const middle=fork.clone().add(new T.Vector3(Math.cos(a),.8+random(),Math.sin(a)))
   branch(fork,middle,.084)
   for(let j=0;j<4;j++){
    const reach=1+random()*1.28,ang=a+random()*1.65-.825
    const tip=new T.Vector3(x+Math.cos(ang)*reach,height+random()*1.22-reach*.7,z+Math.sin(ang)*reach)
    branch(middle,tip,.035)
    spray(tip,.85+random()*.51)
   }
  }
 }
 const bark=new T.InstancedMesh(new T.CylinderGeometry(.56,1,1,7),mat(0x584331),stems.length)
 stems.forEach((v,i)=>bark.setMatrixAt(i,v))
 bark.castShadow=bark.receiveShadow=true
 scene.add(bark)
 const foliage=texture(256,256,c=>{
  c.lineCap='round'
  for(let j=0;j<9;j++){
   const x=random()*210+23,y=random()*164+20
   c.strokeStyle='#5e542d';c.lineWidth=2
   c.beginPath();c.moveTo(117,238);c.lineTo(x,y);c.stroke()
   for(let i=0;i<11;i++){
    const a=random()*.91
    c.fillStyle=['#a7b67c','#f6fcab','#b4c694','#f6f7ca'][i%4]
    c.beginPath();c.ellipse(x+(117-x)*a+random()*32-16,y+(238-y)*a+random()*20-10,13,6,random()*PI,0,PI*2);c.fill()
   }
  }
 })
 const canopy=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshLambertMaterial({map:foliage,alphaTest:.42,side:T.DoubleSide,emissive:0x101205}),leaves.length)
 leaves.forEach(([v,color],i)=>{canopy.setMatrixAt(i,v);canopy.setColorAt(i,color)})
 canopy.castShadow=canopy.receiveShadow=true
 scene.add(canopy)
 const terracotta=mat(0x915338),hedge=mat(0x374929)
 for(const side of [-1,1])for(let i=0;i<5;i++){
  const x=side<0?-23+i*11.85:26-i*11.85
  for(let level=0;level<4;level++)for(let row=0;row<4;row++){
   if(random()<.67)continue
   const u=x+(row-1.5)*2.95,y=4.23+level*3
   box(u,y,side*22.83,1.14,.28,.32,terracotta)
   for(let k=0;k<15;k++)box(u+random()-.5,y+.2,side*(22.8+random()*.3),.15,.12+random()*.53,.13,hedge,random(),random()-.5,random()-.5)
  }
 }
 const cafe=mat(0x744638)
 for(const [x,z] of [[-23.7,21.5],[-5,21.5],[5,-21.5],[18,-21.6]]){
  for(const u of [x,x+2.1]){
   box(u,.76,z,.81,.048,.81,cafe)
   box(u,.39,z,.07,.74,.07,iron)
   box(u,.05,z,.5,.06,.5,iron)
   for(const a of [-1,1]){
    box(u,.46,z+.72*a,.44,.05,.44,cafe)
    box(u,.77,z+.94*a,.44,.22,.036,cafe)
    for(const b of [-1,1]){
     box(u+.19*b,.425,z+.92*a,.028,.85,.028,iron)
     box(u+.19*b,.23,z+.53*a,.028,.46,.028,iron)
    }
   }
  }
 }
 // Cast-iron service covers, flush with the paving.
 const hatch=texture(512,512,c=>{
  c.fillStyle='#242423';c.fillRect(0,0,512,512)
  for(let y=0;y<512;y+=19)for(let x=0;x<512;x+=19){
   c.fillStyle='#494948';c.fillRect(x,y,16,16)
   c.fillStyle='#696969';c.fillRect(x,y,16,2)
  }
  for(const r of [78,210,240,254]){
   c.beginPath();c.arc(256,256,r,0,PI*2);c.strokeStyle='#201f20';c.lineWidth=13;c.stroke()
   c.strokeStyle='#858586';c.lineWidth=4;c.stroke()
  }
  c.fillStyle='#414141';c.fillRect(71,222,370,68)
  c.fillStyle='#989896';c.font='bold 34px Arial';c.fillText('B A R C E L O N A',103,266)
 })
 const castIron=new T.MeshStandardMaterial({map:hatch,bumpMap:hatch,bumpScale:.0018,roughness:.65,metalness:.31,polygonOffset:true,polygonOffsetFactor:-1})
 for(const [x,z] of [[4.8,2.74],[12,-5.1],[-5.7,-10.5],[-16,7.4],[19.9,14.7],[1.5,-4.2]]){
  const lid=add(new T.CircleGeometry(.335,48),castIron,x,.001,z)
  lid.rotation.x=-PI/2;lid.receiveShadow=true
 }
 // Expansion channels and narrow bronze drainage slots.
 for(const x of [-21.6,-6.3,7.2,21.6]){
  for(const z of [-14.45,16.3]){
   box(x,.001,z,.42,.003,.54,iron)
   for(let j=0;j<11;j++)box(x,.003,z-.235+j*.047,.36,.002,.024,dark)
  }
 }

 for(const [m,matrices] of groups){
  const batch=new T.InstancedMesh(cube,m,matrices.length)
  matrices.forEach((v,i)=>batch.setMatrixAt(i,v))
  batch.receiveShadow=true
  batch.castShadow=true
  scene.add(batch)
 }
 const fade=texture(16,256,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#191628aa');g.addColorStop(1,'#19162800')
  c.fillStyle=g;c.fillRect(0,0,w,h)
 })
 function shadow(x,z,w,d,a){
  const plane=add(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:fade,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,opacity:.6}),x,.008,z)
  plane.rotation.set(-PI/2,a,0,'YXZ')
 }
 shadow(0,-19,54,10,0);shadow(0,19,54,10,PI);shadow(-25,0,46,10,PI/2)
 return facade
}
