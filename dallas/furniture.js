import * as T from 'three'
import {H,pathDist,toWorld,surf,SB,phi} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Street furniture: lamps along the street, globe lamps in the park, benches, bins,
 * the painted park entrance sign and the notice board.
 */
export function createFurniture({roadPoint,canopyShade,add,mergeGeometries,scene,canvasTexture,trunkScan}){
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
 return {}
}
