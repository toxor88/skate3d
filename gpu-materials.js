// Three r180 node materials. Physical dimensions and mask channels match materials.js.
import * as T from 'three'
import {
 abs,clamp,dot,float,floor,fract,fwidth,length,max,min,mix,mod,normalMap,
 normalWorldGeometry,positionWorld,positionLocal,select,shadow,sin,smoothstep,
 texture,uniform,uv,vec2,vec3,vec4,pass,getViewPosition,screenUV,screenSize,
 normalize,cross,dFdx,dFdy,round,Fn,Loop,If,normalViewGeometry,positionView,sign,roughness,output,mrt,rtt,wgslFn
} from 'three/tsl'
import {getAbrasion,skatingLines} from './materials.js'

export function combineShadows(sun,daylight){
 // One source, two shadow cameras. Don't light the boots through a building.
 const visibility=min(shadow(sun),shadow(daylight))
 sun.shadow.shadowNode=daylight.shadow.shadowNode=visibility
}

const site=positionWorld
const abrasion=(x,y)=>texture(getAbrasion(),vec2(x,y)).r
const fade=(lo,hi,x)=>smoothstep(lo,hi,x).oneMinus()
const cellTint=(p,x,y,k)=>fract(sin(dot(floor(p),vec2(x,y))).mul(k))

export function stoneMaterial(source,kind,shade,spots){
 const material=new T.MeshStandardNodeMaterial()
 const floorSurface=kind==='plaza'||kind==='deck'
 const panel=kind==='panel',wall=kind==='wall'
 const n=abs(normalWorldGeometry)
 const plane=select(n.y.greaterThan(max(n.x,n.z)),site.xz,select(n.x.greaterThan(n.z),site.zy,site.xy))
 const size=floorSurface?vec2(4.5,2.4):panel?vec2(7.5,5):wall?vec2(5):vec2(2.4,1.8)
 const st=plane.div(size)
 const stone=texture(source.map,st).rgb
 const luma=dot(stone,vec3(.30,.59,.11))
 let tint,rough=float(wall||panel ? .9 : floorSurface ? .88 : .62)
 if(source.roughnessMap){
  const packed=texture(source.roughnessMap,st)
  material.aoNode=packed.r
  rough=rough.mul(packed.g)
 }
 material.normalNode=normalMap(texture(source.normalMap,st),vec2(floorSurface ? .30 : panel ? .24 : .36))
 if(floorSurface){
  const variation=cellTint(st.mul(5),71.37,36.73,213.54)
  const wear=texture(source.map,st.mul(.113).add(.38)).bias(4).g
  tint=mix(vec3(luma),stone,.09).mul(vec3(1.12,1.23,1.37)).mul(variation.mul(.16).add(.8).add(wear.mul(.8)))
  if(kind==='plaza'){
   const path=texture(skatingLines(spots),site.xz.div(vec2(64,48)).add(.5))
   const grain=clamp(luma.sub(.13).mul(3).add(.65),.14,1)
   const dirt=min(.82,path.r.mul(float(1.15).sub(grain.mul(.42))).add(path.g.mul(.95)))
   tint=tint.mul(texture(shade,site.xz.div(80).add(.5)).rgb).mul(dirt.oneMinus()).mul(path.b.mul(.105).oneMinus())
   rough=clamp(rough.sub(path.b.mul(.18)).add(path.r.mul(.16)),.26,.95)
  }
 }else if(wall){
  const vertical=texture(source.map,vec2(site.x.add(site.z).mul(.59),site.y.mul(.046))).r
  const streak=fade(0,1.08,float(3).sub(mod(site.y.sub(.78),3))).mul(smoothstep(.15,.55,vertical))
  tint=uniform(material.color).mul(luma.mul(1.23).add(.44).add(vertical.mul(.12)).sub(streak.mul(.21)))
   .mul(mix(.54,1,smoothstep(0,3.8,site.y)))
 }else if(panel){
  const p=vec2(site.z.add(site.x).mul(.667),site.y.mul(.8))
  const width=max(vec2(.003),fwidth(p))
  const lines=fade(vec2(0),width.add(.003),abs(fract(p.add(.5)).sub(.5))).mul(min(vec2(1),vec2(.012).div(width)))
  const streak=texture(source.map,p.mul(vec2(.145,.012))).r
  tint=vec3(clamp(luma.mul(13),0,.39).add(.55).add(streak.mul(.56)))
   .mul(max(lines.x,lines.y).mul(.21).oneMinus()).mul(mix(.6,1,smoothstep(.75,4,site.y)))
 }else{
  tint=mix(vec3(luma),stone,.2).mul(vec3(.30,.34,.39)).mul(mix(.24,1,smoothstep(0,.16,site.y)))
  if(kind==='ramp'){
   const paving=site.xz.sub(vec2(18,8)).div(vec2(1,.75))
   const grout=fade(vec2(.001),fwidth(paving).add(.003),abs(fract(paving.add(.5)).sub(.5)))
   const wear=texture(source.map,vec2(site.x.mul(.032),site.z.mul(.66).add(site.x.mul(.021)))).r
   tint=tint.mul(cellTint(paving,13.15,59.15,239.41).mul(.22).add(.89).sub(max(grout.x,grout.y).mul(.49)).add(wear.mul(.42)))
  }
  if(kind==='ledge') [tint,rough]=edgeWear(source.map,shade,tint,rough)
 }
 material.userData.stone=kind
 material.colorNode=tint
 material.roughnessNode=rough
 return material
}

function edgeWear(map,half,tint,rough){
 const block=uniform(half)
 const gap=max(block.sub(abs(positionLocal)),vec3(0))
 const along=select(block.x.greaterThan(block.z),site.x,site.z)
 const down=block.y.sub(positionLocal.y),inset=min(gap.x,gap.z)
 const dist=length(vec2(inset,down)),lane=site.x.add(site.z)
 const scuff=abrasion(lane.mul(.237),down.sub(inset).mul(4.7).add(site.y.mul(.13)))
 const nick=abrasion(inset.add(down).mul(6),lane.mul(1.32))
 const cloud=texture(map,vec2(lane.mul(.36),site.y.mul(.7))).bias(3).r
 const chipped=smoothstep(.43,.88,nick.add(cloud.mul(.3)))
 const band=fade(.005,chipped.mul(.024).add(.042),dist)
 const lip=fade(.008,chipped.mul(.009).add(.015),dist)
 const use=smoothstep(.38,.62,texture(getAbrasion(),vec2(lane.mul(.081),site.y.mul(.25))).bias(2).r.add(cloud.mul(.2))).mul(.82).add(.18)
 const polished=use.mul(band).mul(clamp(scuff.mul(.71).add(.17).add(cloud.mul(.58)).add(nick.mul(.29)),0,1))
 const wax=use.mul(fade(.015,.16,dist)).mul(smoothstep(.11,.47,scuff.add(cloud.mul(.3))))
 const grooves=smoothstep(.56,.85,scuff).mul(band).mul(use)
 const joint=fade(.0008,fwidth(along).add(.004),abs(fract(along.div(1.6).add(.5)).sub(.5)).mul(1.6))
  .mul(min(1,float(.013).div(max(fwidth(along),.001))))
 const drip=abrasion(site.y.mul(.24),lane.mul(.63))
 const dirt=smoothstep(.51,.91,drip.add(cloud.mul(.4))).mul(smoothstep(.03,.20,down))
 tint=tint.mul(wax.mul(.52).oneMinus().sub(dirt.mul(.29)))
  .add(vec3(.135,.131,.12).mul(polished.mul(.36).add(lip.mul(chipped).mul(use)).add(grooves.mul(.8))))
  .mul(joint.mul(.62).mul(lip.oneMinus()).oneMinus())
 rough=clamp(rough.add(.205).sub(polished.mul(.28)).sub(wax.mul(.1)).add(chipped.mul(.16)),.16,.89)
 return [tint,rough]
}

export function railFinish(){
 const steel=new T.MeshStandardNodeMaterial()
 const a=positionLocal.y,crown=positionLocal.x.div(.033),u=uv().x
 const scratch=abrasion(a.mul(.31),u.mul(2)),pit=abrasion(u.mul(1.5),a.mul(1.7))
 const aged=abrasion(u.mul(.24),a.mul(.137))
 const rub=smoothstep(.25,.97,crown.add(aged.sub(.5).mul(1.24)).add(scratch.sub(.5).mul(.92)).add(pit.sub(.5).mul(.4)))
 const gouge=smoothstep(.54,.77,scratch).mul(smoothstep(-.55,.42,crown))
 const grain=abrasion(a.mul(1.72).add(u),u.mul(.93).add(a.mul(2.7)))
 const oxide=rub.oneMinus().mul(smoothstep(.52,.81,pit.mul(.46).add(aged.mul(.26)).add(grain.mul(.77)).sub(.245)))
 const base=mix(vec3(.051,.069,.083),vec3(.21,.26,.29),clamp(scratch.add(aged.mul(.4)).sub(.23),0,1))
 const shine=mix(base,vec3(.47,.49,.50).mul(scratch.mul(1.22).add(.37)),rub)
 steel.colorNode=mix(mix(shine,vec3(.74,.72,.68),gouge),vec3(.25,.087,.032),oxide)
 steel.roughnessNode=clamp(float(.53).sub(rub.mul(.30)).sub(gouge.mul(.11)).add(oxide.mul(.24)).add(pit.sub(.5).mul(.28)),.15,.86)
 steel.metalnessNode=mix(.53,.87,rub).mul(oxide.oneMinus())
 return steel
}


// View-space G-buffer. Encode the normal on an octahedron so depth and
// perceptual roughness also fit into this one half-float attachment.
// Roughness uses [0,1]. Higher ranges identify the right and left skate
// without an extra multisampled render target.
const bootTag=uniform(0).onObjectUpdate(({object})=>object.userData.temporalTag||0)
const surfaceData=Fn(({material})=>{
 const n=normalViewGeometry
 const p=n.xy.div(dot(abs(n),vec3(1)))
 const packed=select(n.z.lessThan(0),abs(p.yx).oneMinus().mul(sign(p)),p)
 const finish=material.isMeshStandardMaterial||material.isMeshStandardNodeMaterial?roughness:float(1)
 // Broad stone slabs remain satin even where the texture's roughness dips.
 const stone=material.userData.stone
 const coat=stone==='ramp'||stone==='granite'?max(.56,finish):finish
 return vec4(packed,positionView.z.negate(),coat.add(bootTag))
})

const unpackNormal=wgslFn(`
 fn unpackSurface(p:vec2f) -> vec3f {
  var n=vec3f(p,1.-abs(p.x)-abs(p.y));
  let t=max(-n.z,0.);
  n.x-=select(-t,t,n.x>=0.);
  n.y-=select(-t,t,n.y>=0.);
  return normalize(n);
 }
`)

// Ground-truth ambient occlusion. Search both directions in each view
// slice and integrate the cosine-weighted visible arcs about its normal.
// The result stores occlusion, depth and the octahedral normal for upsampling.
const groundTruthAO=wgslFn(`
 fn groundTruthAO(coord:vec2f, geom:texture_2d<f32>, focal:vec2f) -> vec4f {
  let size=vec2f(textureDimensions(geom));
  let pixel=vec2i(coord*size);
  let data=textureLoad(geom,pixel,0);
  let z=data.z;
  if(z<=.025 || z>=55.){return vec4f(0.,z,data.xy);}
  let center=(vec2f(pixel)+.5)/size;
  let p=vec3f((center-.5)/focal,-1.)*z;
  let view=normalize(-p);
  let n=unpackSurface(data.xy);
  let nv=dot(n,view);
  if(nv<=0.){return vec4f(0.,z,data.xy);}
  let radius=clamp(.24+.062*z,.25,1.35);
  let rangePx=min(size.x*focal.x*radius/z,size.y*.16);
  let bias=max(.0012,.00065*z);
  let cell=floor(vec2f(pixel)*.5);
  let noise=fract(52.982*fract(dot(cell,vec2f(.06711056,.00583715))));
  let angle=noise*.78539816;
  var dir=vec2f(cos(angle),sin(angle));
  var openIntegral=0.;
  var visibleIntegral=0.;
  for(var slice=0;slice<4;slice++){
   let axis=normalize(cross(vec3f(dir.x,-dir.y,0.),view));
   let tangent=cross(view,axis);
   let nt=dot(n,tangent);
   let projected=max(length(vec2f(nv,nt)),.0001);
   let cosN=nv/projected;
   let sinN=nt/projected;
   let tilt=atan2(nt,nv);
   // Initial horizons lie in the tangent plane, not at screen depth.
   let tangentCos=vec2f(sinN,-sinN);
   var horizons=tangentCos;
   let jitter=fract(noise*3.1+f32(slice)*.618);
   for(var j=0;j<6;j++){
    let t=(f32(j)+.32+.62*jitter)/6.;
    let offset=vec2i(round(dir*(1.55+rangePx*t*t)));
    for(var side=0;side<2;side++){
     let q=pixel+select(-offset,offset,side==1);
     if(any(q<vec2i(0)) || any(q>=vec2i(size))){continue;}
     let sampleZ=textureLoad(geom,q,0).z;
     if(sampleZ<=.025 || abs(sampleZ-z)>radius){continue;}
     let pos=vec3f(((vec2f(q)+.5)/size-.5)/focal,-1.)*sampleZ;
     let delta=pos-p;
     let d2=dot(delta,delta);
     if(dot(n,delta)<=bias || d2>=radius*radius){continue;}
     let elevation=dot(view,delta)*inverseSqrt(max(d2,1.e-8));
     let fade=smoothstep(.04,1.,d2/(radius*radius));
     let candidate=mix(elevation,tangentCos[side],fade);
     horizons[side]=max(horizons[side],candidate);
    }
   }
   let h=vec2f(-1.,1.)*acos(clamp(horizons,vec2f(-1.),vec2f(1.)));
   let arc=(cosN+2.*h*sinN-cos(2.*h-tilt))*.25;
   visibleIntegral+=projected*(arc.x+arc.y);
   openIntegral+=projected*(cosN+tilt*sinN);
   dir=vec2f(dir.x-dir.y,dir.x+dir.y)*.70710678;
  }
  let loss=clamp(1.-visibleIntegral/max(openIntegral,.001),0.,1.);
  return vec4f(loss*(1.-smoothstep(38.,55.,z)),z,data.xy);
 }
`,[unpackNormal])

// Keep samples on the same surface, including when looking along the ground.
const resolveAO=wgslFn(`
 fn resolveAO(coord:vec2f, ao:texture_2d<f32>, data:vec4f, focal:vec2f) -> f32 {
  if(data.z<=.025 || data.z>=55.){return 1.;}
  let size=vec2f(textureDimensions(ao));
  let p=coord*size-.5;
  let anchor=vec2i(round(p));
  let center=vec3f((coord-.5)/focal,-1.)*data.z;
  let n=unpackSurface(data.xy);
  var occlusion=0.;
  var weights=.02;
  for(var y=-1;y<=1;y++){
   for(var x=-1;x<=1;x++){
    let q=anchor+vec2i(x,y);
    let sampleAO=textureLoad(ao,q,0);
    if(sampleAO.y<=.025){continue;}
    let offset=vec2f(q)-p;
    let delta=vec3f((coord+offset/size-.5)/focal,-1.)*sampleAO.y-center;
    let plane=dot(n,delta)/(.007+.004*data.z);
    let alignment=smoothstep(.65,.97,dot(n,unpackSurface(sampleAO.zw)));
    let weight=exp2(-.82*dot(offset,offset)-plane*plane)*alignment;
    occlusion+=sampleAO.x*weight;
    weights+=weight;
   }
  }
  return 1.-min(.68,.92*occlusion/weights);
 }
`,[unpackNormal])

// Work at half resolution. All radiance comes from the current HDR scene
// before tone mapping. No history is carried across teleports or spins.
const traceLight=wgslFn(`
 fn traceLight(coord:vec2f, light:texture_2d<f32>, geom:texture_2d<f32>, focal:vec2f, enabled:vec2f, shadowWeight:f32) -> vec4f {
  let size=vec2f(textureDimensions(geom));
  let pixel=vec2i(coord*size);
  let data=textureLoad(geom,pixel,0);
  let depth=data.z;
  if(depth<=0.03 || depth>62.){return vec4f(0.,0.,0.,depth);}
  let center=(vec2f(pixel)+0.5)/size;
  let p=vec3f((center-.5)/focal,-1.)*depth;
  let n=unpackSurface(data.xy);
  let eye=normalize(-p);
  let nv=clamp(dot(n,eye),0.,1.);
  let base=textureLoad(light,pixel,0).rgb;
  let rough=clamp(data.w-2.*floor(data.w*.5),0.,1.);
  var addLight=vec3f(0.);
  // Interleaved spatial offsets, fixed over time to prevent glitter at rest.
  let noise=fract(52.982*fract(dot(vec2f(pixel),vec2f(.06711056,.00583715))));
  if(enabled.x>.5){
   // Integrate light over the newly visible solid angle in each slice.
   // A nearer horizon hides more distant samples in the same direction.
   let radius=clamp(depth*.85,1.8,8.);
   let extent=min(radius*size.x*focal.x/depth,size.y*.44);
   let angle=noise*1.04719755;
   var dir=vec2f(cos(angle),sin(angle));
   var irradiance=vec3f(0.);
   var blocked=0.;
   for(var i=0;i<6;i++){
    var horizon=.032;
    for(var j=0;j<5;j++){
     let s=(f32(j)+.52+.45*noise)*.2;
     let q=vec2i(vec2f(pixel)+.5+dir*(2.+extent*s*s));
     if(any(q<vec2i(0))||any(q>=vec2i(size))){break;}
     let sampleData=textureLoad(geom,q,0);
     if(sampleData.z<=.03){continue;}
     let point=vec3f(((vec2f(q)+.5)/size-.5)/focal,-1.)*sampleData.z;
     let delta=point-p;
     let d2=dot(delta,delta);
     if(d2>=radius*radius || d2<.00005){continue;}
     let incoming=delta*inverseSqrt(d2);
     let elevation=dot(n,incoming);
     if(elevation<=horizon){continue;}
     let weight=(elevation-horizon)*(1.-smoothstep(.0,radius*radius,d2));
     horizon=elevation;
     let emission=max(0.,dot(unpackSurface(sampleData.xy),-incoming));
     let source=min(textureLoad(light,q,0).rgb,vec3f(3.));
     irradiance+=source*weight*sqrt(emission);
     blocked+=weight;
    }
    dir=vec2f(.5*dir.x-.8660254*dir.y,.8660254*dir.x+.5*dir.y);
   }
   let albedo=clamp(sqrt(max(base,vec3f(0.)))*1.3,vec3f(.09),vec3f(.88));
   let diffuse=smoothstep(.08,.37,rough);
   addLight+=(irradiance*albedo*1.62-base*blocked*shadowWeight)*mix(.09,1.,diffuse)/6.;
  }
  if(enabled.y>.5 && rough<.72 && nv>.025){
   // Perspective-correct screen trace. Advance in projected pixels and
   // interpolate reciprocal depth, then refine the first crossing.
   let ray=reflect(-eye,n);
   let start=p+n*max(.008,.0018*depth);
   let reach=min(38.,(depth-.08)/max(.001,ray.z));
   let end=start+ray*reach;
   let fromUV=.5+focal*start.xy/(-start.z);
   let toUV=.5+focal*end.xy/(-end.z);
   let stepUV=toUV-fromUV;
   let span=max(length(stepUV*size),1.);
   let limit=min(1.,size.y*.86/span);
   let z0=1./(-start.z);
   let z1=1./(-end.z);
   var prev=0.;
   for(var k=0;k<32;k++){
    let t=(f32(k)+.65+noise*.35)/32.;
    let u=limit*(.20*t+.8*t*t)+1.5/span;
    let hitUV=fromUV+stepUV*u;
    if(u>1. || any(hitUV<=vec2f(0.)) || any(hitUV>=vec2f(1.))){break;}
    let v=textureLoad(geom,vec2i(hitUV*size),0);
    let z=1./mix(z0,z1,u);
    if(v.z>.03 && z>=v.z){
     var lo=prev;
     var hi=u;
     for(var j=0;j<5;j++){
      let m=(lo+hi)*.5;
      let sampleZ=textureLoad(geom,vec2i((fromUV+stepUV*m)*size),0).z;
      if(sampleZ>.03 && 1./mix(z0,z1,m)>=sampleZ){hi=m;}else{lo=m;}
     }
     let uvHit=fromUV+stepUV*hi;
     let at=vec2i(uvHit*size);
     let surface=textureLoad(geom,at,0);
     let gap=1./mix(z0,z1,hi)-surface.z;
     let thickness=.045+.022*surface.z;
     let alignment=dot(unpackSurface(surface.xy),-ray);
     if(gap>=0. && gap<thickness && alignment>.04 && span*hi>2.){
      let borders=min(uvHit,1.-uvHit);
      let confidence=smoothstep(.0,.075,min(borders.x,borders.y))*(1.-smoothstep(.15,1.,gap/thickness))*smoothstep(.04,.32,alignment);
      let fresnel=pow(1.-nv,4.);
      let strength=mix(.21,.045,smoothstep(.12,.48,rough))+.50*fresnel;
      let gloss=1.-smoothstep(.23,.72,rough);
      let blur=clamp(rough*rough*hi*span*.20,0.,11.);
      let offset=vec2i(round(vec2f(blur,blur*.54)));
      let ortho=vec2i(-offset.y,offset.x);
      let reflected=(textureLoad(light,at,0).rgb*2.+textureLoad(light,at+offset,0).rgb
       +textureLoad(light,at-offset,0).rgb+textureLoad(light,at+ortho,0).rgb+textureLoad(light,at-ortho,0).rgb)/6.;
      addLight+=(min(reflected,vec3f(3.))-base*.58)*strength*gloss*confidence;
      break;
     }
    }
    prev=u;
   }
  }
  return vec4f(addLight,depth);
 }
`,[unpackNormal])

// Bilateral reconstruction keeps a boot's reflection off its silhouette.
const resolveLight=wgslFn(`
 fn resolveLight(coord:vec2f, image:texture_2d<f32>, z:f32) -> vec3f {
  let size=vec2f(textureDimensions(image));
  let p=coord*size-.5;
  let anchor=vec2i(round(p));
  var result=vec3f(0.);
  var sum=.025;
  for(var y=-1;y<=1;y++){
   for(var x=-1;x<=1;x++){
    let at=anchor+vec2i(x,y);
    let s=textureLoad(image,at,0);
    let d=vec2f(at)-p;
    let diff=(z-s.w)/(.012+.015*z);
    let weight=exp2(-1.28*dot(d,d)-diff*diff);
    sum+=weight;
    result+=s.rgb*weight;
   }
  }
  return result/sum;
 }
`)


// Map the current view-space point to the last frame. Only the two boots
// move independently of the plaza. Keeping their transforms separate also
// avoids allocating a full-resolution velocity attachment for the buildings.
const projectLast=wgslFn(`
 fn projectLast(coord:vec2f, data:vec4f, lens:vec2f, plaza:mat4x4f, bootR:mat4x4f, bootL:mat4x4f) -> vec3f {
  let p=vec4f(vec3f((coord-.5)*lens,-1.)*data.z,1.);
  var clip=plaza*p;
  if(data.w>3.5){clip=bootL*p;}
  else if(data.w>1.5){clip=bootR*p;}
  return vec3f(clip.xy/max(clip.w,.001)*vec2f(.5,-.5)+.5,clip.w);
 }
`)

// Accumulate unblurred linear radiance. Reject disocclusions tap by tap
// before clipping the result against the current 3 x 3 neighbourhood.
const accumulate=wgslFn(`
 fn accumulate(coord:vec2f, image:texture_2d<f32>, history:texture_2d<f32>, data:vec4f, last:vec3f, valid:f32) -> vec4f {
  let size=vec2f(textureDimensions(image));
  let pixel=vec2i(coord*size);
  let current=textureLoad(image,pixel,0).rgb;
  let z=data.z;
  if(valid<.5 || z<=.025 || last.z<=.025 || any(last.xy<=vec2f(0.)) || any(last.xy>=vec2f(1.))){
   return vec4f(current,z);
  }
  let source=last.xy*size-.5;
  let base=vec2i(floor(source));
  let f=fract(source);
  var prior=vec3f(0.);
  var confidence=0.;
  for(var i=0;i<4;i++){
   let stepXY=vec2i(i%2,i/2);
   let h=textureLoad(history,base+stepXY,0);
   let w=1.-abs(vec2f(stepXY)-f);
   let dz=abs(h.a-last.z)/(.012+.015*last.z);
   let weight=w.x*w.y*(1.-smoothstep(.3,1.,dz));
   prior+=weight*h.rgb;
   confidence+=weight;
  }
  if(confidence<.08){return vec4f(current,z);}
  prior/=confidence;
  var low=current;
  var high=current;
  var avg=vec3f(0.);
  var square=vec3f(0.);
  for(var y=-1;y<=1;y++){
   for(var x=-1;x<=1;x++){
    let at=clamp(pixel+vec2i(x,y),vec2i(0),vec2i(size)-1);
    let s=textureLoad(image,at,0).rgb;
    low=min(low,s);
    high=max(high,s);
    avg+=s;
    square+=s*s;
   }
  }
  avg/=9.;
  let sigma=sqrt(max(square/9.-avg*avg,vec3f(0.)));
  let motion=length((coord-last.xy)*size);
  let moving=smoothstep(.35,6.,motion);
  let extent=sigma*mix(1.6,1.08,moving)+.001;
  let clipped=clamp(prior,max(low,avg-extent),min(high,avg+extent));
  let trust=mix(.88,select(.68,.53,data.w>1.5),moving)*confidence;
  return vec4f(mix(current,clipped,trust),z);
 }
`)

// Integrate a short shutter interval along screen velocity. A depth gate
// prevents distant pavement from bleeding across the boots and rail.
const shutter=wgslFn(`
 fn shutter(coord:vec2f, image:texture_2d<f32>, geom:texture_2d<f32>, data:vec4f, last:vec3f, exposure:f32) -> vec4f {
  let size=vec2f(textureDimensions(image));
  let pixel=vec2i(coord*size);
  let center=textureLoad(image,pixel,0).rgb;
  let boot=data.w>1.5;
  if(exposure<=0. || data.z<.025 || last.z<.025){return vec4f(center,1.);}
  let flow=(last.xy-coord)*size;
  let speed=length(flow);
  let radius=min(speed*exposure*select(.5,.12,boot),size.y*select(.019,.003,boot));
  if(radius<.65){return vec4f(center,1.);}
  let axis=flow*(radius/max(speed,.001));
  let count=i32(clamp(ceil(radius),2.,8.));
  var sum=center;
  var weights=1.;
  for(var j=-count;j<=count;j++){
   if(j==0){continue;}
   let t=f32(j)/f32(count);
   let q=pixel+vec2i(round(axis*t));
   if(any(q<vec2i(0))||any(q>=vec2i(size))){continue;}
   let other=textureLoad(geom,q,0);
   if(abs(other.w-data.w)>1.1){continue;}
   let dz=abs(other.z-data.z)/(.025+data.z*.075);
   let weight=(1.-smoothstep(.2,1.,dz))*(1.-.4*abs(t));
   sum+=textureLoad(image,q,0).rgb*weight;
   weights+=weight;
  }
  return vec4f(sum/weights,1.);
 }
`)

function linearQuad(node){
 const material=new T.NodeMaterial()
 material.fragmentNode=node
 material.depthTest=material.depthWrite=material.toneMapped=false
 return new T.QuadMesh(material)
}

// Centred, eight-sample Halton sequence (bases 2 and 3).
const jitterPattern=[[.0625,-1/6],[-.1875,1/6],[.3125,-7/18],[-.3125,-1/18],
 [.1875,5/18],[-.0625,-5/18],[.4375,1/18],[-.375,7/18]]

function temporalPass(renderer,camera,world,feet){
 const target=()=>new T.RenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
 const current=target(),history=[target(),target()]
 const size=new T.Vector2()
 const lens=uniform(new T.Vector2()),valid=uniform(0),shutterTime=uniform(0)
 const previousVP=new T.Matrix4(),previousFeet=feet.map(()=>new T.Matrix4())
 const transforms=[0,1,2].map(()=>uniform(new T.Matrix4()))
 const geometry=texture(world.getTexture('surface'),screenUV)
 const last=projectLast(screenUV,geometry,lens,...transforms)
 const input=texture(current.texture,screenUV)
 const resolve=history.map((_,i)=>linearQuad(accumulate(screenUV,input,texture(history[1-i].texture),geometry,last,valid)))
 const present=[...history,current].map(target=>{
  const post=new T.PostProcessing(renderer)
  post.outputNode=shutter(screenUV,texture(target.texture),geometry,geometry,last,shutterTime)
  return post
 })
 let index=0,phase=0,previousTime=0,previousSettings=-1
 const projection=new T.Matrix4(),previousRotation=new T.Quaternion(),previousPosition=new T.Vector3()
 const reset=()=>{previousTime=0;phase=0}
 document.addEventListener('visibilitychange',reset)
 function draw(source,settings){
  const now=performance.now(),dt=(now-previousTime)/1000
  renderer.getDrawingBufferSize(size)
  const resized=current.width!==size.x||current.height!==size.y
  if(resized)for(const t of [current,...history])t.setSize(size.x,size.y)
  const cut=resized||!previousTime||dt>.12||settings!==previousSettings||
   camera.position.distanceToSquared(previousPosition)>4||Math.abs(camera.quaternion.dot(previousRotation))<.97
  const taa=!!(settings&4),blur=!!(settings&8)
  if(cut)phase=0
  valid.value=cut?0:1
  // Roughly 1/100 s at normal frame rates, capped for long frames.
  shutterTime.value=blur&&!cut?Math.min(1,.010/Math.max(.001,dt)):0
  camera.updateMatrixWorld()
  projection.copy(camera.projectionMatrix)
  const m=projection.elements
  lens.value.set(2/m[0],-2/m[5])
  transforms[0].value.multiplyMatrices(previousVP,camera.matrixWorld)
  feet.forEach((foot,i)=>{
   foot.updateWorldMatrix(true,false)
   transforms[i+1].value.copy(foot.matrixWorld).invert().multiply(camera.matrixWorld)
    .premultiply(previousFeet[i]).premultiply(previousVP)
   previousFeet[i].copy(foot.matrixWorld)
  })
  // Motion excludes subpixel jitter, keeping a stationary view sharp.
  previousVP.multiplyMatrices(projection,camera.matrixWorldInverse)
  previousPosition.copy(camera.position)
  previousRotation.copy(camera.quaternion)
  if(taa){
   const [x,y]=jitterPattern[phase++%jitterPattern.length]
   camera.projectionMatrix.elements[8]-=2*x/size.x
   camera.projectionMatrix.elements[9]+=2*y/size.y
   camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
  const old=renderer.getRenderTarget()
  try{
   renderer.setRenderTarget(current)
   source.quad.render(renderer)
   if(taa){
    renderer.setRenderTarget(history[index])
    resolve[index].render(renderer)
   }
  }finally{
   renderer.setRenderTarget(old)
   camera.projectionMatrix.copy(projection)
   camera.projectionMatrixInverse.copy(projection).invert()
  }
  present[taa?index:2].render()
  if(taa)index=1-index
  previousTime=now
  previousSettings=settings
 }
 return {draw,reset}
}

// Keep the same render attachments while toggling. The baseline
// skips the ray tracing and reconstruction, retaining the original AO.
export function makeCameraPass(renderer,scene,camera,feet){
 const world=pass(scene,camera,{samples:4})
 if(!renderer.backend.isWebGPUBackend)return createPass(renderer,world,camera)
 world.setMRT(mrt({output,surface:surfaceData()}))
 feet.forEach((foot,i)=>foot.traverse(m=>{if(m.isMesh)m.userData.temporalTag=(i+1)*2}))
 camera.coordinateSystem=renderer.coordinateSystem
 camera.updateProjectionMatrix()
 const temporal=temporalPass(renderer,camera,world,feet)
 const effects=new T.Vector2(1,1)
 effects.mask=31
 // Build only the combinations in use. Disabled effects do no tracing.
 const passes=new Map()
 const render=()=>{
  const lighting=!!(effects.mask&3),gtao=!!(effects.mask&16)
  const key=(lighting?1:0)+(gtao?2:0)
  if(!passes.has(key))passes.set(key,createPass(renderer,world,camera,lighting?effects:null,gtao))
  const source=passes.get(key)
  if(effects.mask&12){
   source.prepare()
   temporal.draw(source,effects.mask)
  }else{
   temporal.reset()
   source()
  }
 }
 render.reset=temporal.reset
 render.effects=effects
 return render
}

// The original spiral AO is the fallback when GTAO is switched off.
function createPass(renderer,world,camera,effects,gtao=false){
 const post=new T.PostProcessing(renderer)
 const color=world.getTextureNode()
 const depth=world.getTextureNode('depth')
 const inverse=uniform(camera.projectionMatrixInverse)
 const focal=new T.Vector2(),size=new T.Vector2()
 const lens=uniform(focal)
 const surface=(effects||gtao)?world.getTextureNode('surface'):null
 const half=node=>rtt(node,1,1,{type:T.HalfFloatType,depthBuffer:false})
 // With GTAO, retain bounced radiance but omit SSGI's occlusion estimate.
 const indirect=effects?half(traceLight(screenUV,color,surface,lens,uniform(effects),float(gtao?0:.31))):null
 const ao=gtao?half(groundTruthAO(screenUV,surface,lens)):null
 const view=coord=>getViewPosition(coord,depth.sample(coord).r,inverse)
 const spiral=Fn(()=>{
  const coord=screenUV
  const p=view(coord).toVar()
  const n=normalize(cross(dFdy(p),dFdx(p))).toVar()
  const distance=p.z.negate()
  const occ=float(0).toVar()
  If(distance.lessThan(55),()=>{
   const radius=clamp(distance.mul(.054),.18,1.3)
   const pixels=clamp(radius.mul(screenSize.y).div(distance.mul(inverse.element(1).y).mul(2)),5,65)
   const dir=vec2(1,0).toVar()
   Loop(16,({i})=>{
    const f=float(i).add(1).div(16)
    const offset=round(dir.mul(pixels.mul(f).mul(f).add(1))).div(screenSize)
    const delta=view(coord.add(offset)).sub(p)
    const len=length(delta)
    const facing=max(0,dot(n,delta).div(max(len,.0001)).sub(.072))
    occ.addAssign(facing.mul(fade(0,radius,len)))
    dir.assign(dir.mul(-.73737).add(vec2(dir.y.negate(),dir.x).mul(.67549)))
   })
  })
  return clamp(occ.mul(.136).oneMinus(),.46,1)
 })
 post.outputNode=Fn(()=>{
  const coord=screenUV
  const ss=coord.mul(2).sub(1)
  const reflected=effects?resolveLight(coord,indirect,surface.z):vec3(0)
  const shaded=gtao
   ?color.rgb.mul(resolveAO(coord,ao,surface,lens)).add(reflected)
   :color.rgb.add(reflected).mul(spiral())
  const rgb=max(vec3(0),shaded).mul(float(1.025).sub(dot(ss,ss).mul(.078)))
  return vec4(rgb,1)
 })()
 const prepare=()=>{
  if(indirect||ao){
   const m=camera.projectionMatrix.elements
   focal.set(.5*m[0],-.5*m[5])
   renderer.getDrawingBufferSize(size)
   const w=Math.ceil(size.x/2),h=Math.ceil(size.y/2)
   for(const node of [indirect,ao])if(node&&(node.width!==w||node.height!==h))node.setSize(w,h)
  }
 }
 const draw=()=>{prepare();post.render()}
 draw.prepare=prepare
 draw.quad=linearQuad(post.outputNode)
 return draw
}
