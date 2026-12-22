import * as T from 'three'
import {SB,toWorld,pathDist,surf,hillY,streetOffset,toPath,WALL_OUT,smooth} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Trees, palms, shrubs and the drought-tolerant planting, merged per material and
 * added to the scene. Uses the seeded park layout random stream in a fixed order.
 */
export function createTrees({reseed,trunkScan,leafPhoto,leafMask,canvasTexture,plantNormals,windTime,sunDir,qualityLevel,canopyShade,rand,add,mergeGeometries,sun,roadPoint,palmScan,scene,bermudaScan,stoneScan,bushScan,cement}){
 let foliageMesh
 const trunks=[],cores=[],blobs=[]
 // The layout seed is independent of the number of strokes used by other textures.
 reseed(353973178)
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
 return {foliageMesh,leafMap}
}
