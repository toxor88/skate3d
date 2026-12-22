import * as T from 'three'
import {SB,H} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Parked cars: extruded side profile, glass cabin, wheels and lights, merged per material.
 */
export function createCars({roadPoint,mergeGeometries,add,boxGeo,asphalt}){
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
 return {}
}
