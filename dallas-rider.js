import * as T from 'three'

const V=(...xyz)=>new T.Vector3(...xyz)
const {sin,cos,PI}=Math
const mix=(a,b,t)=>a.clone().lerp(b,t)
const material=(color,roughness=.85,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness})
function attach(parent,geometry,mat,x=0,y=0,z=0){
 const m=new T.Mesh(geometry,mat)
 m.castShadow=m.receiveShadow=true
 m.position.set(x,y,z)
 parent.add(m)
 return m
}

// MakeHuman CC0 mesh subsets, converted from decimetres into the skater frame.
export async function anatomy(){
 const data=await new T.FileLoader().setResponseType('json').loadAsync('./assets/dallas_anatomy.json')
 return data.map(([vertices,index],part)=>{
  const g=new T.BufferGeometry(),pos=[],colors=[]
  for(let i=0;i<vertices.length;i+=3){
   const x=vertices[i],y=vertices[i+1],z=vertices[i+2]
   if(part)pos.push((z-1.6)*.086,(y-2.55)*.086,-(x-4.2)*.086)
   else{
    pos.push((z-.36)*.103,(y-5.62)*.103,-x*.103)
    const beard=T.MathUtils.smoothstep(z,.7,1.3)*(1-T.MathUtils.smoothstep(y,6.43,6.86))
    const lip=Math.exp(-((y-6.55)**2*160+x*x*15))*Math.max(0,z-1)
    colors.push(1-.48*beard,.95-.45*beard-.45*lip,.91-.39*beard-.26*lip)
   }
  }
  g.setIndex(index)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  if(!part)g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
 })
}

// Continuous garment around a bent centreline. Parallel transport prevents
// the seam rolling around the knee as the two skates change orientation.
function garment(root,mat,profile,seed){
 const n=28,g=new T.BufferGeometry(),indices=[],colors=[],uv=[],clothCoords=[]
 const p=new T.BufferAttribute(new Float32Array(n*profile.length*3),3).setUsage(T.DynamicDrawUsage)
 for(let j=0;j<profile.length;j++)for(let i=0;i<n;i++){
  const a=j*n+i,b=j*n+(i+1)%n
  if(j)indices.push(a-n,a,b-n,b-n,a,b)
  const tone=(profile[j][3]??1)*(i===7||i===21?.76:1)
  colors.push(tone,tone,tone)
  clothCoords.push(i/n,profile[j][0])
  uv.push(profile===jacket?(.5-i/n)*3.95+.5:i/n,profile===jacket?(i<7||i>21?-1:(profile[j][0]-.255)*2.65):profile[j][0])
 }
 g.setIndex(indices)
 g.setAttribute('position',p)
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setAttribute('cut',new T.Float32BufferAttribute(clothCoords,2))
 const obj=attach(root,g,mat)
 obj.frustumCulled=false
 const normal=V(),lateral=V(),axis=V()
 return (a,b,c,time,cuff)=>{
  lateral.set(0,0,1)
  const centers=profile.map(([u])=>{
   if(u>=.5)return mix(b,c,2*u-1)
   if(!cuff)return mix(a,b,u*2)
   // Follow the boot for the first 55 mm, then turn towards the knee.
   // Preserve the ankle target even when a topside skate rolls on its side.
   return u<.1?mix(a,cuff,u*10):mix(cuff,b,(u-.1)/.4)
  })
  for(let j=0;j<profile.length;j++){
   const [u,r,w]=profile[j]
   axis.subVectors(centers[Math.min(j+1,centers.length-1)],centers[Math.max(0,j-1)]).normalize()
   if(Math.abs(lateral.dot(axis))>.99)lateral.set(1,0,0)
   normal.crossVectors(axis,lateral).normalize()
   lateral.crossVectors(normal,axis)
   for(let i=0;i<n;i++){
    const t=i*2*PI/n
    const fold=1+.042*sin(7*t+u*5+seed)+.035*sin(u*49+2*sin(3*t+u*7)+seed+.25*sin(time*3))
    const x=r*cos(t)*fold,z=w*sin(t)*fold,o=centers[j]
    p.setXYZ(j*n+i,o.x+x*normal.x+z*lateral.x,o.y+x*normal.y+z*lateral.y,o.z+x*normal.z+z*lateral.z)
   }
  }
  p.needsUpdate=true
  g.computeVertexNormals()
 }
}
const leg=[[0,.032,.031,.5],[.06,.037,.036],[.10,.041,.039,.65],[.14,.047,.045],[.18,.061,.06],[.20,.068,.067],[.22,.072,.072],[.27,.079,.078],[.34,.075,.075],[.4,.071,.071],[.44,.076,.073],[.47,.07,.07,.8],[.5,.086,.078],[.55,.085,.081],[.63,.092,.084],[.75,.104,.091],[.86,.112,.097],[.93,.115,.1],[1,.093,.081],[1.05,.055,.057]]
const sleeve=[[0,.038,.038,.6],[.055,.039,.039],[.06,.049,.048,.7],[.09,.057,.055],[.14,.051,.05],[.21,.059,.058],[.31,.062,.06],[.42,.057,.056],[.46,.065,.063],[.5,.06,.062],[.55,.07,.066],[.65,.075,.07],[.8,.081,.075],[.94,.085,.082],[1,.078,.073],[1.05,.061,.058],[1.1,.008,.008]]
const jacket=[[-.15,.151,.208,.6],[-.12,.159,.212],[-.08,.154,.211,.75],[-.03,.16,.219],[.04,.158,.209],[.12,.132,.18],[.2,.138,.18],[.32,.132,.177],[.49,.136,.194],[.65,.143,.212],[.74,.139,.221],[.8,.134,.218],[.85,.126,.205],[.92,.109,.162],[.98,.081,.099],[1.02,.066,.075],[1.04,.066,.074,.65]]
function cloth(color){
 const m=material(color)
 m.vertexColors=true
 m.side=T.DoubleSide
 m.onBeforeCompile=s=>{
  s.vertexShader='attribute vec2 cut;varying vec2 panel;varying vec2 fiber;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nfiber=uv;panel=cut;')
  s.fragmentShader='varying vec2 panel;varying vec2 fiber;\n'+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 weave=panel*vec2(235.,380.);
   float seam=abs(fract(panel.x*2.)-.5);
   float thread=(1.-smoothstep(.002,.006+fwidth(seam),abs(seam-.014)))*(1.-smoothstep(.012,.065,fwidth(seam)));
   float along=panel.y*72.+3.2*sin(panel.x*12.566+panel.y*10.);
   float grain=sin(along)*sin(12.566*panel.x+panel.y*5.);
   float foldEdge=pow(abs(grain),3.)*(1.-smoothstep(.2,2.,fwidth(along)));
   diffuseColor.rgb*=1.-.145*foldEdge+.085*thread;
   float detail=1.-smoothstep(.15,.55,length(fwidth(weave)));
   diffuseColor.rgb*=1.+detail*.13*sin(weave.x*6.28)*sin(weave.y*6.28);
  `)
 }
 return m
}
// The print uses the garment UVs so it folds and stretches with the back panel.
let backPrint
function outerwear(shell){
 if(!backPrint){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=512
  const g=canvas.getContext('2d')
  g.translate(256,246)
  g.fillStyle=g.strokeStyle='#e6d6b2'
  g.textAlign='center'
  g.font='italic 900 78px Arial'
  g.fillText('MESA',0,101)
  g.font='bold 19px Arial'
  g.fillText('S K A T E   C L U B',0,133)
  g.lineWidth=7
  for(let i=0;i<5;i++){
   g.beginPath()
   g.moveTo(-108,-8-i*15)
   g.lineTo(-37,-8-i*15)
   g.lineTo(13,-52-i*15)
   g.lineTo(51,-19-i*15)
   g.lineTo(100,-19-i*15)
   g.stroke()
  }
  g.globalCompositeOperation='destination-out'
  for(let i=0;i<4300;i++)g.fillRect(131*Math.sin(i*37.2),148*Math.sin(i*6.23),1+i%3,2)
  backPrint=new T.CanvasTexture(canvas)
  backPrint.colorSpace=T.SRGBColorSpace
  backPrint.anisotropy=4
 }
 const m=cloth(shell.color)
 const base=m.onBeforeCompile
 m.onBeforeCompile=s=>{
  base(s)
  s.uniforms.printMap={value:backPrint}
  s.fragmentShader='uniform sampler2D printMap;\n'+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec4 ink=texture2D(printMap,fiber);
   diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,.86*ink.a);
  `)
 }
 return m
}
export function createSkater(root,[face,hand]){
 const denim=cloth(0x384353),shell=cloth(0xa34b2c),knit=material(0x20232b),rubber=material(0x252326)
 const skin=material(0xce8867,.64)
 skin.vertexColors=true
 const head=new T.Group()
 root.add(head)
 attach(head,face,skin)
 const hair=attach(head,new T.SphereGeometry(1,28,14),material(0x382820),-.026,.165,0)
 hair.scale.set(.062,.075,.079)
 const cap=attach(head,new T.SphereGeometry(1,36,22,0,2*PI,0,1.85),knit,.012,.208,0)
 cap.scale.set(.115,.111,.094)
 const band=attach(head,new T.CylinderGeometry(.098,.097,.046,48,1,true),knit,.012,.211,0)
 band.scale.x=1.2
 const glass=material(0x241e1b,.19,.32)
 for(const side of [-1,1]){
  const lens=attach(head,new T.SphereGeometry(1,22,12),glass,.118,.171,.037*side)
  lens.scale.set(.015,.026,.043)
  lens.rotation.y=-side*.33
  attach(head,new T.BoxGeometry(.115,.009,.007),rubber,.048,.177,.077*side)
 }
 const torso=garment(root,outerwear(shell),jacket,3)
 const hood=attach(root,new T.TorusGeometry(.091,.059,16,36),material(0x903d26))
 hood.material.vertexColors=false
 hood.scale.set(.96,1.16,1.13)
 const seat=attach(root,new T.SphereGeometry(1,24,16),material(0x384353))
 seat.scale.set(.112,.097,.171)
 const limbs=[1,-1].map(side=>{
  const glove=attach(root,hand,rubber)
  glove.scale.z=side
  return {side,glove,pants:garment(root,denim,leg,side),arm:garment(root,shell,sleeve,side)}
 })
 return (S,feet,time,compression)=>{
  const air=S.mode==='air'?sin(PI*Math.min(1,S.flight/Math.max(.2,S.duration))):0
  const rail=S.mode==='grind'?1:S.mode==='air'&&S.target?
   T.MathUtils.smoothstep(S.flight,S.target.t*.48,S.target.t):
   S.exitT>=0?1-T.MathUtils.smoothstep(S.exitT,0,.24):0
  const push=S.mode==='ground'?S.push*(1-S.brake):0
  const beat=sin(S.phase*2*PI)*push
  const bend=Math.min(1,.74*compression+.58*sin(PI*Math.min(1,(.95-S.impact)/.39))+.87*air+.95*rail+.23*S.brake)
  const lean=.19+.18*Math.min(S.speed/7,1)+.46*bend+.07*push
  const anchors=feet.map(f=>V(-.035,.165,0).applyQuaternion(f.quaternion).add(f.position))
  const hip=V(-.11-.155*bend-.085*push,.974-.295*bend-.081*push+.019*beat*beat,.075*S.turn-.061*beat)
  // Limit pelvis height by the reach of both legs before solving the knee pole.
  anchors.forEach((v,i)=>{
   const d=(hip.x-v.x)**2+(hip.z+limbs[i].side*.096-v.z)**2
   hip.y=Math.min(hip.y,v.y+Math.sqrt(Math.max(.04,.846**2-d)))
  })
  seat.position.copy(hip)
  const up=V(sin(lean),cos(lean),.13*S.turn-.08*beat).normalize()
  const neck=hip.clone().addScaledVector(up,.563)
  const twist=(S.fakie?-.92:0)+.24*beat+.34*rail+.24*air
  const across=V(sin(twist),-.1*S.turn,cos(twist)).normalize()
  torso(hip,mix(hip,neck,.49).add(V(-.033,.013,0)),neck,time)
  head.position.copy(neck).add(V(.013,-.024,0))
  head.rotation.set(.08*S.turn,twist-(S.fakie?1.12:0),-.12-.12*bend,'YXZ')
  hood.position.copy(neck).add(V(-.059,-.022,0))
  hood.rotation.set(PI/2,-.33,0)
  limbs.forEach(({side,glove,pants,arm},i)=>{
   const ankle=anchors[i],socket=hip.clone().add(V(0,0,.096*side))
   const axis=ankle.clone().sub(socket),length=axis.length()
   axis.normalize()
   const pole=V(1,0,side*(.14+.68*rail+.22*air)-.43*feet[i].rotation.y)
   pole.addScaledVector(axis,-pole.dot(axis)).normalize()
   const knee=mix(ankle,socket,.5).addScaledVector(pole,Math.sqrt(Math.max(0,.425**2-length*length*.25)))
   const liner=V(-.065,.233,0).applyQuaternion(feet[i].quaternion).add(feet[i].position)
   const cuff=V(-.063,.288,0).applyQuaternion(feet[i].quaternion).add(feet[i].position)
   pants(liner,knee,socket,time,cuff)
   const shoulder=neck.clone().addScaledVector(up,-.083).addScaledVector(across,.188*side)
   const reach=.22+.68*air+(.92+.26*side)*rail+.12*sin(time*3+side)*rail
   const swing=side*beat*.9-.33+.18*bend+.54*side*rail+.14*side
   const elbow=shoulder.clone().addScaledVector(V(swing,-cos(reach),side*sin(reach)).normalize(),.307)
   const wrist=elbow.clone().addScaledVector(V(swing+.69,-cos(reach)*.79,side*sin(reach)).normalize(),.26)
   arm(wrist,elbow,shoulder,time)
   glove.position.copy(wrist)
   glove.quaternion.setFromUnitVectors(V(.48,-.67,.57*side).normalize(),wrist.clone().sub(elbow).normalize())
  })
 }
}
