import * as T from 'three'
import {glsl} from './daytime.js'
import {SB,toWorld,pathDist,surf,hillY,streetOffset,toPath,WALL_OUT,smooth,streetAngle,streetX,streetZ} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Trees, palms, shrubs and the drought-tolerant planting, merged per material and
 * added to the scene. Uses the seeded park layout random stream in a fixed order.
 */
export function createTrees({reseed,plantNormals,windTime,sunDir,qualityLevel,canopyShade,rand,add,mergeGeometries,roadPoint,palmPack,treePack,shrubPack,lod,scene,bermudaScan,stoneScan,cement,day}){
 // The layout seed is independent of the number of strokes used by other textures.
 reseed(353973178)
 // Wind strength increases along the spine of a frond. Bend only foliage,
 // leaving the trunk and the point where each frond attaches stationary.
 // kind: 'palm' or 'crown' (trees and shrubs); sway (and the crown's shade) come from uv1.
 function breeze(mat,kind){
  const palm=kind==='palm'
  mat.side=T.DoubleSide
  mat.onBeforeCompile=shader=>{
   plantNormals(shader)
   shader.uniforms.windTime=windTime
   // Thin leaflets lose coverage in the smaller mip levels. Restore it with distance.
   shader.fragmentShader='#define LEAF_SHADOW\n'+(palm?'':'varying float crownShade;\n')+shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 footprint=fwidth(vMapUv)*2048.;
    diffuseColor.a*=1.+.3*max(0.,log2(max(footprint.x,footprint.y)));
    ${palm?'':'diffuseColor.rgb*=crownShade;'}
   `)
   // Forward scattering through sunlit leaf tips, strongest in backlight.
   shader.uniforms.toSun={value:sunDir}
   shader.fragmentShader='uniform vec3 toSun;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 lightView=mat3(viewMatrix)*toSun;
    float through=pow(max(0.,dot(-normalize(vViewPosition),lightView)),6.);
    float rim=1.-abs(dot(normal,normalize(vViewPosition)));
    outgoingLight+=diffuseColor.rgb*${glsl([1.48*day.through[0],.93*day.through[1],.34*day.through[2]])}*through*(.14+.92*rim);
    #include <opaque_fragment>
   `)
   shader.vertexShader='uniform float windTime;\n'+'attribute vec2 uv1;\n'+(palm?'':'varying float crownShade;\n')+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec2 anchor=batchingMatrix[3].xz;
    ${palm?'':'crownShade=uv1.y;'}
    float phase=dot(anchor,vec2(.48,.31))${palm?'+position.x*.5':'+position.x*.9+position.y*.6'};
    float gust=sin(windTime*1.35+phase)+.38*sin(windTime*3.1+phase*2.7);
    float amount=${palm?'uv1.x*.13':'uv1.x*.055'};
    transformed+=amount*vec3(gust,.4*cos(windTime*1.75+phase),.6*gust);
   `)
  }
  mat.customProgramCacheKey=()=>kind+'LeafWind'
 }
 // Trees and shrubs have their own layout seed.
 let leafSeed=11
 const rnd=()=>(leafSeed=leafSeed*16807%2147483647)/2147483647
 const up=new T.Vector3(0,1,0),bq=new T.Quaternion()
 // Scanned trees from the model pack (positions in path coordinates s, n).
 const treeLimits=[15,40,420]
 function plantTree(x,y,z,name,height){
  const model=treePack.models[name],size=height/(name==='tree0'?9:6.5)
  // The second scan includes a disc of sand around the trunk: bury it.
  y-=name==='tree0'?.12:.34*size
  const matrix=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromAxisAngle(up,rnd()*2*PI),new T.Vector3(size,size*(.93+.16*rnd()),size))
  const dry=rnd()
  lod.place(model,matrix,{limits:treeLimits,color:new T.Color(.86+.34*dry,.94+.12*dry,.95-.25*dry)})
 }
 function tree(ps,pn,s=1,kind=0){
  const [x,z]=toWorld(ps,pn)
  if(pathDist(x,z)<3.6*s)return
  // The other park dressing shares this random stream: draw as many numbers as before.
  for(let i=[36,16,0][kind];i>0;i--)rand()
  // No trees on the paved car park.
  if(x>SB+38&&x<SB+80&&z>-25&&z<-4)return
  const y=surf(x,z).y
  canopyShade(x,z,2.8*s,.8)
  // A low sun draws the soft shade out to one side.
  if(ps>SB+6&&day.longShade){
   const [ax,az]=day.longShade
   for(let j=1;j<=6;j++)canopyShade(x+j*ax*s,z+j*az*s,(.8+.41*j)*s,.42)
  }
  // Crowns are about 1.25 (tree1) and 1 (tree0) times as wide as high: keep them off the stairs.
  const room=(pathDist(x,z)-2.4)*(kind===1?1.55:2)
  plantTree(x,y,z,kind===1?'tree1':'tree0',min([9.4,6.1,7.4][kind]*s,max(4,room)))
 }
 tree(-2.2,8.5,1.1,1);tree(-13.5,-9,1.2);tree(-23,7,1);tree(-19,-6,1.3);tree(-28,15,.9,2);tree(-16,-17,1.1,1)
 tree(5,10.5,.9,1);tree(9,-11,1);tree(6,-13,.8,2);tree(15,12,1.1,1);tree(17,-10,1.2)
 for(let i=0;i<46;i++){
  const x=SB+9.4+rand()*65,z=(rand()-.5)*110
  if(z>-1&&z<5)continue
  tree(x,z,.8+rand()*.6,Math.floor(rand()*3))
 }
 for(const [x,z,r] of [[-36,-33,1.05],[-33,-21,.89],[-37,-3,1.25],[-35,10.5,.84],[-31.9,29.6,1.18],[-22,-39,1.12],[-4,-35,.92],[12,-42,1.31],[33.1,-30.4,.96],[45,-39,1.25]])
  plantTree(x,hillY(x,z),z,'tree0',8.3*r)
 {
  const {materials}=treePack
  const leaf=new T.MeshLambertMaterial({map:materials.leaf.map,color:new T.Color(1.9,1.72,1.35),alphaTest:.35})
  breeze(leaf,'crown')
  materials.leaf=leaf
  materials.bark.color.setRGB(1.35,1.3,1.25)
 }
 // Scanned shrubs: two species, three shapes, heights in metres as built.
 const shrubHeight={shrub0:2,shrub1:1.3,shrub2:1.5}
 const shrubColor=k=>new T.Color(.84+.34*k,.94+.12*k,.98-.22*k)
 {
  const {materials}=shrubPack
  const leaf=new T.MeshLambertMaterial({map:materials['shrub-leaf'].map,color:new T.Color(1.6,1.55,1.3),alphaTest:.35})
  breeze(leaf,'crown')
  materials['shrub-leaf']=leaf
 }
 // Irregular clusters of evergreen shrubs break up the foundations.
 for(let i=0;i<88;i++){
  const x=i<40?-39+rnd()*2:(i-40)*1.78-33,z=i<40?i*1.72-38:-42+rnd()*2
  if(rnd()<.2)continue
  const r=.78+rnd()*.82
  // A tall one with a lower one leaning into it closes the row.
  for(const [name,height,off] of [[rnd()<.55?'shrub0':'shrub2',1.62*r,0],[rnd()<.5?'shrub1':'shrub2',1.1*r,.62*r]]){
   const a=rnd()*2*PI,sx=x+off*cos(a),sz=z+off*sin(a),k=height/shrubHeight[name],wide=k*(1.12+.25*rnd())
   // The rows cross the street: nothing grows on the road or the pavements.
   const across=streetOffset(sx,sz),paved=across>-.9&&across<15.1&&abs((sx-streetX)*cos(streetAngle)+(sz-streetZ)*sin(streetAngle))<46
   const turn=rnd()*2*PI,tone=shrubColor(rnd())
   if(!paved)lod.place(shrubPack.models[name],new T.Matrix4().compose(new T.Vector3(sx,hillY(sx,sz)-.05,sz),new T.Quaternion().setFromAxisAngle(up,turn),new T.Vector3(wide,k,wide)),{limits:[9,26,420],color:tone})
  }
 }
 // Palms from the model pack: own random stream, so the seeded park layout is untouched.
 {
  let seedP=31
  const r=()=>(seedP=seedP*16807%2147483647)/2147483647
  const {models,materials}=palmPack
  const palm=(x,z,h)=>{
   if(pathDist(x,z)<.9)return
   const k=h*(.92+.16*r())/10,kind=r()<.62?'palm0':'palm1'
   // The second model has the wider, heavier crown: keep it lower.
   const size=kind==='palm1'?k*.8:k
   const matrix=new T.Matrix4().compose(new T.Vector3(x,surf(x,z).y-.06,z),bq.setFromAxisAngle(up,r()*2*PI),new T.Vector3(size,size,size))
   lod.place(models[kind],matrix,{limits:[16,42,400],color:new T.Color(.86+.3*r(),.95+.14*r(),.84+.2*r())})
  }
  // the street at the top (both kerbs, the head of the stairs stays open)
  for(let a=-41;a<=41;a+=9){
   if(abs(a+1)>6)palm(...roadPoint(a+r()*1.5,1.35),9.5+r()*3)
   palm(...roadPoint(a+4+r()*1.5,12.9),9.5+r()*3.5)
  }
  // the foot of the stairs and the edge of the car park
  for(const [s,n] of [[SB+4,7.5],[SB+2,-11],[SB+14,10],[SB+15,-11]])palm(...toWorld(s,n),9+r()*3)
  for(let x=SB+40;x<SB+79;x+=7.6)palm(x+r(),-3.6,10+r()*3)
  // The photographed fronds were lit by an overcast sky; lift them to the level's evening light.
  const leaf=new T.MeshLambertMaterial({map:materials['palm-leaf'].map,color:new T.Color(1.75,1.7,1.25),alphaTest:.4})
  breeze(leaf,'palm')
  materials['palm-bark'].color.setRGB(1.5,1.4,1.3)
  materials['palm-leaf']=leaf
 }
 // Drought-tolerant planting in clusters outside the two grind lines.
 // A folded blade has a brighter rim, a dusty centre and a dark base.
 {
  let state=348
  const r=()=>(state=state*16807%2147483647)/2147483647
  const P=[],C=[],indices=[],rocks=[],blades=[]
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
    const shrub=j===1||j===6&&qualityLevel.samples
    if(shrub){
     const s=.53+size*.88
     // The taller shrub with a lower one at its foot, both following the slope.
     // The first bed lies in front of the park sign: keep it low.
     const tall=ps<2?.62:1.25
     for(const [name,height,off] of [[j===1?'shrub0':'shrub2',tall*s,0],['shrub1',.72*s,.5*s]]){
      const a=rnd()*2*PI,k=height/shrubHeight[name],spot=[]
      plant(spot,x+off*cos(a),z+off*sin(a),rnd()*2*PI,k*(1.05+.2*rnd()),k,.23,.04)
      lod.place(shrubPack.models[name],spot[0],{limits:[9,26,300],color:shrubColor(rnd())})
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
  function tufts([geo,map,alphaMap],list){
   const mat=new T.MeshLambertMaterial({map,alphaMap,alphaTest:.31,side:T.DoubleSide})
   const colors=[],v=geo.attributes.position
   for(let i=0;i<v.count;i++){
    const t=smooth(v.getY(i),0,.106)
    const light=(.55+.81*t)*1.24
    colors.push(light,light,light*.93)
    geo.attributes.normal.setXYZ(i,0,1,0)
   }
   geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
   mat.vertexColors=true
   mat.customProgramCacheKey=()=>'park-grass'
   mat.onBeforeCompile=sh=>{
    plantNormals(sh)
    // The source is black outside the alpha mask. Compensate for coverage lost to mip filtering.
    sh.fragmentShader=sh.fragmentShader.replace('#include <alphamap_fragment>',`
     #include <alphamap_fragment>
     diffuseColor.rgb=max(diffuseColor.rgb/max(diffuseColor.a,.32),vec3(.066,.082,.026));
    `)
    sh.uniforms.windTime=windTime
    sh.vertexShader='uniform float windTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     vec3 anchor=instanceMatrix[3].xyz;
     float phase=windTime*1.35+dot(anchor.xz,vec2(.48,.31));
     float bend=clamp(position.y*9.,0.,1.);
     transformed.xz+=bend*bend*.006*vec2(sin(phase),.46*cos(phase*1.4));
    `)
   }
   batch(geo,mat,list,false)
  }
  if(bermudaScan)tufts(bermudaScan,blades)
 }
}
