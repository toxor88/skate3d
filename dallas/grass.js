import * as T from 'three'
import {SB,toWorld,surf,pathDist,streetOffset} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Instanced grass tufts on the slopes beside the stairs and on the lawn at the bottom.
 */
export function createGrass({canvasTexture,rand,grassLook,qualityLevel,scene}){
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

 return {tuftMeshes}
}
