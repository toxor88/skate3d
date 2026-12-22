import * as T from 'three'
import {getAbrasion} from '../materials.js'
import {kinks,toWorld,RISE,phi,STAIR_HALF,WALL_OUT,WALL_IN,RE,line,WALL,ARC0,TURN,centre,NA,RUN,H,B0,YL,NB,stairY,RS,rails,railPoint,railTop,RAIL,railSlope,railStretch,streetAngle,walkOutline,walkJoints,hillY,SB,entryJoints,onPath} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * The staircase, retaining walls, fence, street on top, kerb leaves and the rest of the
 * spot geometry, built from the plan curve in path.js and added to the scene.
 */
export function createSpot({lightFrom,stepLight,paint,add,cement,hardWear,worldUV,concrete,railSteel,scene,fence,walk,streetDetails,facadeMap,facadeNormal,asphalt,canvasTexture,mergeGeometries,grass,fallenLeaf,fallenMask}){
 let roadPoint            // (along, across) on the top street -> world [x,z]; set while the street is built
 // ---------------------------------------------------------------- the spot
 // Samples along s, always including the kinks so the profile stays exact.
 function sList(a,b,step=.1){
  const n=max(1,Math.ceil((b-a)/step)),out=[]
  for(let i=0;i<=n;i++)out.push(a+(b-a)*i/n)
  for(const k of kinks)if(k>a&&k<b)out.push(k)
  return [...new Set(out)].sort((p,q)=>p-q)
 }
 // Solid that follows the plan curve: s∈[a,b], n∈[n0,n1], top(s)/bottom(s) heights.
 // Flat-shaded triangles; each face is wound to point away from the solid.
 function band(a,b,n0,n1,top,bot,step=.1,out={pos:[],uv:[]}){
  const S=sList(a,b,step)
  const P=(s,n,y)=>{
   const [x,z]=toWorld(s,n),v=new T.Vector3(x,y,z)
   v.run=s;v.offset=n
   return v
  }
  const e1=new T.Vector3(),e2=new T.Vector3()
  function quad(p,q,r,t,dir,uvs){
   e1.subVectors(q,p);e2.subVectors(r,p)
   const flip=e1.cross(e2).dot(dir)<0
   const tri=flip?[p,r,q,p,t,r]:[p,q,r,p,r,t],tuv=flip?[0,2,1,0,3,2]:[0,1,2,0,2,3]
   for(const v of tri){
    out.pos.push(v.x,v.y,v.z)
    if(out.corners){
     // On the horizontal tread measure distance from the riser. On its
     // front face measure height above the following tread.
     const corner=dir.y>0?v.run-a:dir.y===0&&v.run===b?v.y-top(b)+RISE:2
     out.corners.push(v.offset,corner)
    }
   }
   for(const i of tuv)out.uv.push(...uvs[i])
  }
  const dirAt=s=>{const f=phi(s);return [new T.Vector3(cos(f),0,sin(f)),new T.Vector3(-sin(f),0,cos(f))]}
  for(let i=0;i<S.length-1;i++){
   const s=S[i],u=S[i+1],[,N]=dirAt((s+u)/2)
   const t00=P(s,n0,top(s)),t01=P(s,n1,top(s)),t10=P(u,n0,top(u)),t11=P(u,n1,top(u))
   const b00=P(s,n0,bot(s)),b01=P(s,n1,bot(s)),b10=P(u,n0,bot(u)),b11=P(u,n1,bot(u))
   quad(t00,t10,t11,t01,new T.Vector3(0,1,0),[[t00.x,t00.z],[t10.x,t10.z],[t11.x,t11.z],[t01.x,t01.z]])
   quad(b00,b10,t10,t00,N.clone().negate(),[[s,bot(s)],[u,bot(u)],[u,top(u)],[s,top(s)]])
   quad(b01,b11,t11,t01,N,[[s,bot(s)],[u,bot(u)],[u,top(u)],[s,top(s)]])
  }
  for(const [s,sign] of [[a,-1],[b,1]]){
   const [D]=dirAt(s)
   const p=P(s,n0,bot(s)),q=P(s,n1,bot(s)),r=P(s,n1,top(s)),t=P(s,n0,top(s))
   quad(p,q,r,t,D.multiplyScalar(sign),[[n0,bot(s)],[n1,bot(s)],[n1,top(s)],[n0,top(s)]])
  }
  return out
 }
 // One-bounce approximation for the concave step and wall joints. Affect
 // indirect light only, leaving the directional shadow test intact.
 function stairLight(base){
  const mat=lightFrom(base.clone(),stepLight,.82)
  mat.customProgramCacheKey=()=>base===paint?'stair-paint':'stair-cement'
  mat.onBeforeCompile=sh=>{
   base.onBeforeCompile(sh)
   sh.vertexShader='attribute vec2 corner; varying vec2 stairEdge;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    stairEdge=corner;
   `)
   sh.fragmentShader='varying vec2 stairEdge;\n'+sh.fragmentShader.replace('#include <aomap_fragment>',`
    #include <aomap_fragment>
    float toWall=max(0.,${STAIR_HALF}-abs(stairEdge.x));
    float toStep=max(0.,stairEdge.y);
    float ambient=(1.-.56*exp(-toWall*7.))*(1.-.52*exp(-toStep*18.));
    reflectedLight.indirectDiffuse*=ambient;
    reflectedLight.indirectSpecular*=ambient;
    reflectedLight.indirectDiffuse+=ambient*diffuseColor.rgb*
     (vec3(.084,.048,.017)*exp(-toStep*5.)+vec3(.046,.032,.02)*exp(-toWall*3.));
   `)
  }
  return mat
 }
 function bandMesh(data,mat,shadow=true){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(data.pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2))
  if(data.corners)g.setAttribute('corner',new T.Float32BufferAttribute(data.corners,2))
  g.computeVertexNormals()
  return add(g,mat,shadow)
 }
 // Formed concrete cheek walls. UV.x follows the bend; UV.y unwraps the
 // chamfer and the two vertical faces around the 35 cm cap.
 function retainingWalls(postLocations){
  const positions=[],coords=[],shade=[]
  const width=WALL_OUT-WALL_IN
  const samples=sList(-1.1,RE+.1,.078)
  const crossSection=(s,side)=>{
   const height=line(s)+WALL
   const gap=Math.min(...postLocations.map(t=>abs(s-t)))
   const ring=.34*Math.exp(-gap*gap/.014)
   function vertex(n,drop,v,ao){
    const [x,z]=toWorld(s,n)
    return [x,height-drop,z,s+side*2.7,v,ao]
   }
   const lo=side===1?WALL_IN:-WALL_OUT,hi=lo+width
   const bevel=.013+.003*sin(s*23+side)+.002*cos(s*35)
   return [vertex(lo,2,-2,.54),vertex(lo,.078,-.084,.91),
    vertex(lo,bevel,-.006,.95),vertex(lo+bevel,0,.013,1.08),
    vertex(lo+width/2,0,width/2,1-ring),
    vertex(hi-bevel,0,width-.013,1.08),vertex(hi,bevel,width+.006,.95),
    vertex(hi,.078,width+.084,.91),vertex(hi,2,width+2,.54)]
  }
  function push([x,y,z,u,v,a]){
   positions.push(x,y,z);coords.push(u,v);shade.push(a,a,a)
  }
  for(const side of [-1,1]){
   const sections=samples.map(s=>crossSection(s,side))
   for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i]
    for(let j=0;j<a.length-1;j++){
     for(const v of [a[j],a[j+1],b[j],b[j],a[j+1],b[j+1]])push(v)
    }
   }
   for(const end of [0,sections.length-1]){
    const section=sections[end]
    for(let j=1;j<section.length-1;j++){
     const face=[section[0],section[j],section[j+1]]
     if(!end)face.reverse()
     for(const [x,y,z,u,v,a] of face)push([x,y,z,z+.43*x,y,a])
    }
   }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  geo.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  geo.computeVertexNormals()
  const cap=new T.MeshStandardMaterial({...cement,vertexColors:true,normalScale:new T.Vector2(.83,.83),roughness:.96})
  lightFrom(cap,stepLight,1.14)
  cap.onBeforeCompile=sh=>{
   sh.uniforms.wearField=hardWear
   sh.uniforms.abrasion={value:getAbrasion()}
   sh.fragmentShader='uniform sampler2D wearField,abrasion;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 st=vMapUv*2.5;
    float dist=min(st.y,.35-st.y);
    float runoff=max(0.,-dist);
    float grit=texture2D(roughnessMap,vMapUv*3.1).r;
    float drip=texture2D(abrasion,vec2(st.y*.17,st.x*.86)).r;
    float crack=texture2D(wearField,st*.29+.16).r;
    float scratch=texture2D(abrasion,st*vec2(.55,4.4)).r;
    float joint=abs(fract(st.x/2.08+.31)-.5)*2.08;
    float groove=1.-smoothstep(.004,.008+fwidth(joint),joint);
    float rim=1.-smoothstep(.006,.036+.023*scratch,abs(dist));
    float polish=rim*smoothstep(.22,.62,scratch)*grit;
    float stains=smoothstep(.54,.77,drip+.11*(grit-.8))*smoothstep(.0,.06,runoff);
    stains*=.45+.55*texture2D(abrasion,st*vec2(.12,.32)).r;
    diffuseColor.rgb*=vec3(.86,.82,.76)*(1.-.56*groove)*(1.-.39*crack)*(1.-.23*stains);
    diffuseColor.rgb*=1.-.15*smoothstep(.15,.53,runoff);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.155,.139,.108)*(.45+scratch),polish*.72);
   `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor-.51*polish+.14*groove,.26,1.);
   `)
  }
  add(geo,cap)
 }

 // Box in the straight frame of the street on top (local x = s, local z = n).
 function topBox(s0,s1,y0,y1,n0,n1){
  const g=new T.BoxGeometry(s1-s0,y1-y0,n1-n0)
  g.translate((s0+s1)/2-ARC0,(y0+y1)/2,(n0+n1)/2)
  g.rotateY(-TURN)
  const [x,z]=centre(ARC0)
  g.translate(x,0,z)
  return worldUV(g)
 }
 {
  // treads (each one follows the curve) and the worn yellow nosing paint
  const steps={pos:[],uv:[],corners:[]},strips={pos:[],uv:[]}
  const tread=(s0,s1,y)=>band(s0,s1,-STAIR_HALF,STAIR_HALF,()=>y,()=>y-1.4,.12,steps)
  for(let k=0;k<NA-1;k++)tread(k*RUN,(k+1)*RUN,H-RISE*(k+1))
  tread((NA-1)*RUN,B0,YL)
  for(let k=0;k<NB-1;k++)tread(B0+k*RUN,B0+(k+1)*RUN,YL-RISE*(k+1))
  const nose=s=>{
   const y=stairY(s-.01)
   // broad yellow band on every nosing, as in the reference photo
   band(s-.13,s+.003,-STAIR_HALF+.03,STAIR_HALF-.03,()=>y+.004,()=>y,.2,strips)
   band(s,s+.004,-STAIR_HALF+.03,STAIR_HALF-.03,()=>y+.004,()=>y-.09,.2,strips)
  }
  for(let k=0;k<NA;k++)nose(k*RUN)
  for(let k=0;k<NB;k++)nose(B0+k*RUN)
  bandMesh(steps,stairLight(concrete))
  bandMesh(strips,paint,false).receiveShadow=true
  // Fence: 33 mm top tube (same radius as the MACBA rail, so the contact fit carries over),
  // four lower bars (as in the reference photo), posts. The top tube is short cylinders so railFinish keeps its crown on top.
  const up=new T.Vector3(0,1,0),X=new T.Vector3(),Y=new T.Vector3(),Z=new T.Vector3(),basis=new T.Matrix4()
  function orient(mesh,a,b){
   Y.subVectors(a,b).normalize()
   X.copy(up).addScaledVector(Y,-up.dot(Y)).normalize()
   Z.crossVectors(X,Y)
   mesh.quaternion.setFromRotationMatrix(basis.makeBasis(X,Y,Z))
   mesh.position.addVectors(a,b).multiplyScalar(.5)
  }
  const posts=[]
  for(let i=0;i<kinks.length-1;i++){
   const a=kinks[i],b=kinks[i+1],n=Math.max(1,Math.ceil((b-a)/1.8))
   for(let j=0;j<n;j++)posts.push(a+(b-a)*j/n)
  }
  posts.push(RE)
  retainingWalls(posts)
  const ss=sList(RS,RE,.25)
  // Keep local cylinder coordinates for the wear shader. Instance transforms
  // stretch only the axis, so all segments retain the same 33 mm radius.
  const tube=new T.InstancedMesh(new T.CylinderGeometry(.033,.033,.25,36),railSteel,(ss.length-1)*rails.length)
  const segment=new T.Object3D()
  let tubeIndex=0
  tube.castShadow=tube.receiveShadow=true
  scene.add(tube)
  for(const rail of rails){
   const at=(s,dy)=>{const [x,z]=railPoint(rail,s);return new T.Vector3(x,railTop(s)+dy,z)}
   const pts=ss.map(s=>at(s,-.033))
   for(let i=0;i<pts.length-1;i++){
    const a=pts[i],b=pts[i+1]
    orient(segment,a,b)
    segment.scale.y=(a.distanceTo(b)+.002)/.25
    segment.updateMatrix()
    tube.setMatrixAt(tubeIndex++,segment.matrix)
   }
   for(const k of kinks.slice(1,-1))add(new T.SphereGeometry(.033,24,12),railSteel).position.copy(at(k,-.033))
   for(const drop of [.14,.28,.42,.56]){
    const path=new T.CurvePath()
    const bp=ss.map(s=>at(s,-.033-drop))
    for(let i=0;i<bp.length-1;i++)path.add(new T.LineCurve3(bp[i],bp[i+1]))
    add(new T.TubeGeometry(path,bp.length*2,.016,8,false),fence)
   }
   for(const [s,dir] of [[RS,-1],[RE,1]]){
    const cap=add(new T.CylinderGeometry(.034,.034,.012,24),fence)
    const a=at(s,-.033),b=at(s+dir*.05,-.033),tan=b.sub(a).normalize()
    cap.quaternion.setFromUnitVectors(up,tan)
    cap.position.copy(a).addScaledVector(tan,.006)
   }
   for(const s of posts){
    const h=RAIL-WALL-.03,[x,z]=railPoint(rail,s)
    add(new T.CylinderGeometry(.021,.021,h,12),fence).position.set(x,line(s)+WALL+h/2,z)
    // Feet sit flush with the sloping coping. Anchor bolts and washers are
    // baked into the static fence batch together with the mounting plate.
    const tilt=atan(railSlope(s+.001)/railStretch(rail,s))
    const pose=new T.Quaternion().setFromEuler(new T.Euler(0,-phi(s),tilt,'YXZ'))
    const mount=(geo,u,v,w)=>{
     const mesh=add(geo,fence)
     mesh.quaternion.copy(pose)
     mesh.position.set(u,v,w).applyQuaternion(pose).add(new T.Vector3(x,line(s)+WALL,z))
    }
    mount(new T.TorusGeometry(.025,.003,6,18).rotateX(PI/2),0,.032,0)
    mount(new T.BoxGeometry(.128,.012,.128),0,.006,0)
    mount(new T.CylinderGeometry(.023,.036,.023,12),0,.022,0)
    for(const u of [-.045,.045])for(const w of [-.045,.045]){
     mount(new T.CylinderGeometry(.013,.013,.003,10),u,.0135,w)
     mount(new T.CylinderGeometry(.009,.009,.009,6),u,.0195,w)
    }
   }
  }
  // Top: a small pad at the head of the stairs, then the Dallas St sidewalk and road,
  // which run past the stairs at ~60° (satellite: road ≈ 21° N of E, top flight ≈ 39° S of E).
  add(topBox(-2.2,0,H-.5,H+.003,-WALL_OUT,WALL_OUT),walk)
  {
   const ang=streetAngle,e=new T.Vector3(cos(ang),0,sin(ang)),up=new T.Vector3(0,1,0)
   const side=new T.Vector3().crossVectors(e,up)          // right-handed frame: x=e, y=up, z=side
   const [ox,oz]=toWorld(-1.0,0),frame=new T.Matrix4().makeBasis(e,up,side).setPosition(ox,0,oz)
   // "behind" the stairs is -side here
   const back=side.dot(new T.Vector3(-cos(TURN),0,-sin(TURN)))>0?1:-1
   const roadBox=(b0,b1,y0,y1,a0=-45,a1=45)=>{
    const g=new T.BoxGeometry(a1-a0,y1-y0,abs(b1-b0))
    g.translate((a0+a1)/2,(y0+y1)/2,back*(b0+b1)/2)
    g.applyMatrix4(frame)
    return worldUV(g)
   }
   roadPoint=(a,b)=>{const v=new T.Vector3(a,0,back*b).applyMatrix4(frame);return [v.x,v.z]}
   streetDetails({roadPoint,roadBox,H,mergeGeometries,add})
   add(roadBox(.03,14.18,-.5,H-.12,0,44.98),new T.MeshStandardMaterial({map:facadeMap,normalMap:facadeNormal,color:0xb1a398}))
   add(roadBox(0,2.6,H-.5,H),walk)
   add(roadBox(2.6,2.75,H-.5,H+.002),concrete)
   add(roadBox(2.75,11.5,H-.5,H-.004),asphalt).receiveShadow=true
   for(const o of [-.09,.09])add(roadBox(7.06+o,7.18+o,H-.004,H-.001),paint,false)
   add(roadBox(11.5,14.2,H-.5,H),walk)
  // Pavement joints, repaired utility covers and amber road studs.
  {
   const seams=[],studs=[],covers=[]
   for(let a=-44;a<45;a+=2.2){
    seams.push(roadBox(.01,2.6,H-.002,H+.001,a,a+.012),roadBox(11.5,14.2,H-.002,H+.001,a,a+.012))
   }
   for(let a=-42;a<44;a+=3.8)studs.push(roadBox(7.071,7.169,H-.003,H+.012,a,a+.1))
   const iron=canvasTexture(512,512,(g,w,h)=>{
    g.fillStyle='#484347';g.fillRect(0,0,w,h)
    g.translate(256,256);g.rotate(.48)
    g.strokeStyle='#22222a'
    for(const radius of [250,234,217,105,95]){
     g.lineWidth=7;g.beginPath();g.arc(0,0,radius,0,2*PI);g.stroke()
    }
    for(let x=-210;x<=210;x+=23)for(let y=-210;y<=210;y+=23){
     if(Math.hypot(x,y)>202||Math.hypot(x,y)<116)continue
     g.fillStyle='#1b1b20';g.fillRect(x-9,y,18,8)
     g.fillStyle='#928878';g.fillRect(x-9,y-2,18,3)
    }
    g.textAlign='center';g.fillStyle='#aa9e8d';g.font='900 29px Arial'
    g.fillText('LA MESA',0,-2);g.fillText('WATER',0,31)
   })
   for(const a of [-33,-8.9,15,34]){
    const [x,z]=roadPoint(a,8.48)
    covers.push(new T.CircleGeometry(.37,40).rotateX(-PI/2).translate(x,H-.002,z))
   }
   add(mergeGeometries(covers),new T.MeshStandardMaterial({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,map:iron,bumpMap:iron,bumpScale:.004,metalness:.58,roughness:.64,color:0xa9a8a6}),false).receiveShadow=true
   add(mergeGeometries(seams),new T.MeshLambertMaterial({color:0x544d46,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),false).receiveShadow=true
   add(mergeGeometries(studs),new T.MeshStandardMaterial({color:0xffae28,emissive:0x743500,roughness:.26}),false).receiveShadow=true
  }
  }
  // One continuous cap avoids overlapping surfaces at the junction.
  {
   const shape=new T.Shape(walkOutline.map(p=>new T.Vector2(p.x,-p.y)))
   const slab=new T.ExtrudeGeometry(shape,{depth:.38,bevelEnabled:false})
   add(worldUV(slab.rotateX(-PI/2).translate(0,-.38,0)),walk)
   const joints=walkJoints.map(([a,b])=>{
    const yaw=Math.atan2(b.y-a.y,b.x-a.x)
    return new T.PlaneGeometry(a.distanceTo(b),.016).rotateX(-PI/2).rotateY(-yaw)
     .translate((a.x+b.x)/2,.001,(a.y+b.y)/2)
   })
   const grout=new T.MeshLambertMaterial({color:0x817b72,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
   add(mergeGeometries(joints),grout,false).receiveShadow=true
  }
  // Hill: world grid, dense (12 cm) around the curved stairs so the grass meets the walls cleanly.
  const axis=(lo,hi,d0,d1,fine)=>{
   const out=[]
   for(let v=lo;v<=hi;){out.push(v);v+=v>=d0&&v<=d1?fine:v>=d0-5&&v<=d1+5?.5:1.5}
   return out
  }
  const xsG=axis(-60,90,-4,16,.12),zsG=axis(-80,80,-7.5,4.5,.12)
  const pos=[],uv=[],idx=[]
  for(const x of xsG)for(const z of zsG){pos.push(x,hillY(x,z),z);uv.push(x,z)}
  const nz=zsG.length
  for(let i=0;i<xsG.length-1;i++)for(let j=0;j<nz-1;j++){
   const a=i*nz+j,b=a+nz
   idx.push(a,a+1,b,b,a+1,b+1)
  }
  const hill=new T.BufferGeometry()
  hill.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  hill.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  hill.setIndex(idx)
  hill.computeVertexNormals()
  add(hill,grass).castShadow=false
 }

 // Wind collects individual leaves at the kerbs and stair returns. The cutouts
 // have a slight fold down the midrib and use the same local height as each tread.
 {
  let state=1043
  const r=()=>(state=state*16807%2147483647)/2147483647
  const parts=[],tints=[]
  function scatter(x,y,z){
   const u=Math.floor(r()*5),len=.06+.095*r(),yaw=2*PI*r()
   const g=new T.PlaneGeometry(len*.39,len,2,2).rotateX(-PI/2)
   const {position,uv}=g.attributes
   for(let i=0;i<uv.count;i++){
    const a=uv.getX(i),b=uv.getY(i)
    uv.setXY(i,(u*171+6+162*a)/1024,.49+.51*b)
    position.setY(i,len*(.11*abs(a-.5)+.07*(b-.5)**2))
   }
   g.computeVertexNormals()
   parts.push(g.rotateY(yaw).translate(x,y+.002,z))
   const dry=r(),shade=.72+r()*.62
   for(let i=0;i<g.index.count;i++)tints.push((1.1+dry*1.6)*shade,(1.-dry*.72)*shade,.6*shade)
  }
  for(let i=0;i<250;i++){
   const a=(r()-.5)*53,b=r()<.5?2.85+r()**3*1.7:11.4-r()**3*2.35
   const [x,z]=roadPoint(a,b)
   scatter(x,H-.004,z)
  }
  for(let i=0;i<145;i++){
   const s=r()*SB,n=(r()<.5?-1:1)*(1.51-r()**3*.62)
   // Stay clear of the vertical riser and painted strip.
   if(stairY(s-.09)!==stairY(s+.22))continue
   const [x,z]=toWorld(s,n)
   scatter(x,stairY(s),z)
  }
  for(let i=0;i<78;i++){
   const edge=entryJoints[Math.floor(r()*entryJoints.length)]
   const t=.04+r()**3*.4
   const p=edge[0].clone().lerp(edge[1],r()<.5?t:1-t)
   p.x+=(r()-.5)*1.6;p.y+=(r()-.5)*1.6
   if(onPath(p.x,p.y))scatter(p.x,0,p.y)
  }
  const litter=mergeGeometries(parts)
  litter.setAttribute('color',new T.Float32BufferAttribute(tints,3))
  add(litter,new T.MeshLambertMaterial({map:fallenLeaf,alphaMap:fallenMask,vertexColors:true,alphaTest:.47}))
 }

 return {roadPoint}
}
