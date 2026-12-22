// @ts-check
import * as T from 'three'
import {getAbrasion} from '../materials.js'

const {sin,cos,PI,sqrt}=Math
const smooth=T.MathUtils.smoothstep

/**
 * Dallas skate finish: procedural liner/frame prints and the per-material shader tweaks
 * for the Aeon FBX. canvasTexture(w,h,paint) is the shared painted-texture helper.
 * @param {{canvasTexture:(w:number,h:number,paint:(g:CanvasRenderingContext2D,w:number,h:number)=>void)=>T.CanvasTexture}} deps
 */
export function createSkateFinish({canvasTexture}){
 // Dallas skate finish. All masks use the FBX's local Z-up coordinates in mm.
 // Reuse one seamless, irregular knit print on the collar and tongue.
 const linerPrint=canvasTexture(256,256,(g,w,h)=>{
  const tile=g.createImageData(w,h),cells=14,tau=2*PI
  const jitter=(/** @type {number} */ i)=>{const a=sin(i*37.27+12.71)*43758.5453;return a-Math.floor(a)}
  const points=Array.from({length:cells*cells},(_,i)=>[.06+.88*jitter(2*i),.06+.88*jitter(2*i+1)])
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const u=x/w,v=y/h
   const a=u*cells+.39*sin(tau*(u+3*v))+.12*cos(tau*(5*u-7*v))
   const b=v*cells+.32*cos(tau*(4*u-v))+.11*sin(tau*(7*u+6*v))
   const ix=Math.floor(a),iy=Math.floor(b)
   let d1=9,d2=9
   for(let j=iy-1;j<=iy+1;j++)for(let i=ix-1;i<=ix+1;i++){
    const [dx,dy]=points[(j+cells)%cells*cells+(i+cells)%cells]
    const d=(i+dx-a)**2+(j+dy-b)**2
    if(d<d1){d2=d1;d1=d}else if(d<d2)d2=d
   }
   const ridge=1-smooth(sqrt(d2)-sqrt(d1),.065,.23)
   const yarn=4*sin(tau*(x+y)/4)+6*jitter(y*w+x)
   const k=4*(y*w+x)
   tile.data[k]=19+51*ridge+yarn
   tile.data[k+1]=24+57*ridge+yarn
   tile.data[k+2]=38+68*ridge+yarn
   tile.data[k+3]=255
  }
  g.putImageData(tile,0,0)
 })
 const linerTag=canvasTexture(128,64,g=>{
  g.fillStyle='#15141b'
  g.fillRect(0,0,128,64)
  g.fillStyle='#fa4944'
  g.font='900 33px Arial'
  g.fillText('MY',8,29)
  g.fillText('FIT',8,56)
  g.fillRect(70,7,50,50)
  g.fillStyle='#241824'
  g.beginPath();g.moveTo(96,10);g.lineTo(114,39);g.lineTo(80,39);g.fill()
  g.fillRect(80,43,34,6)
 })
 const framePrint=canvasTexture(256,64,g=>{
  g.fillStyle='white'
  g.font='bold italic 60px Arial'
  g.textAlign='center'
  for(let i=0;i<4;i++)g.fillText('AEON'[i],32+64*i,54,34)
 })
 /**
  * @param {T.MeshStandardMaterial} m
  * @param {() => number} random
  */
 function skateFinish(m,random){
  const sole=m.name==='Frame',wheel=m.name==='Wheel_Urethane',cuff=m.name==='Cuff'
  const liner=m.name==='Liner'
  if(m.name==='Metal'){
   m.metalness=.39
   m.envMapIntensity=.32
   // Leave the sockets dark, with rubbed finish on the exposed axle rims.
   m.onBeforeCompile=(/** @type {any} */ sh)=>{
    sh.vertexShader='varying vec3 boltP;\n'+sh.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\nboltP=position*1000.;')
    sh.fragmentShader='varying vec3 boltP;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
     if(boltP.z<40.){
      float x=abs(boltP.x);
      float radius=length(vec2(x-(x>100.?138.75:68.8),boltP.z-29.));
      diffuseColor.rgb*=.22+.78*smoothstep(1.95,2.4,radius);
      diffuseColor.rgb+=vec3(.11,.106,.1)*smoothstep(6.6,7.8,radius);
     }
    `)
   }
   m.customProgramCacheKey=()=>'dallas-axles'
   return
  }
  if(m.name==='Wheel_Core'||m.name==='Strap')return
  if(liner||m.name==='Laces'){
   m.bumpScale=.0003
   m.envMapIntensity=.13
   if(!liner)return
  }
  // Pick once per part, never per frame or shader recompilation.
  const offsets=new T.Vector4(random(),random(),random(),random())
  const slope=(random()-.5)*(sole?.15:.85)
  const pattern=new T.Vector4(slope,slope+(random()<.5?-1:1)*(.27+.6*random()),.75+random()*.65,.75+random()*.5)
  m.onBeforeCompile=(/** @type {any} */ sh)=>{
   sh.uniforms.wearOffsets={value:offsets}
   if(liner){
    sh.uniforms.linerPrint={value:linerPrint}
    sh.uniforms.linerTag={value:linerTag}
   }
   else{
    sh.uniforms.scuffMap={value:getAbrasion()}
    sh.uniforms.wearPattern={value:pattern}
    if(sole)sh.uniforms.framePrint={value:framePrint}
   }
   const varyings='varying vec3 bootP,bootN;\n'
   sh.vertexShader=varyings+sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nbootP=position*1000.;bootN=normal;')
   if(liner){
    sh.fragmentShader=varyings+'uniform sampler2D linerPrint,linerTag;uniform vec4 wearOffsets;\n'+sh.fragmentShader
     .replace('#include <color_fragment>',`#include <color_fragment>
      vec3 p=bootP;
      vec2 radial=vec2(p.x+62.,p.y);
      float around=atan(radial.y,radial.x)/6.2831853;
      vec2 knitUV=vec2(around*6.,p.z/43.)+wearOffsets.xy;
      vec3 knit=texture2D(linerPrint,knitUV).rgb;
      // Follow the curved collar, keeping the inside of the boot dark.
      float outer=smoothstep(-.12,.28,dot(bootN.xy,radial/max(1.,length(radial)))+.45*bootN.z);
      float hem=275.-.006*(p.x+52.)*(p.x+52.)+6.*smoothstep(-25.,-8.,p.x);
      float piping=smoothstep(hem-.55,hem+.55,p.z)*smoothstep(-100.,-72.,p.x)*outer;
      float seam=1.-smoothstep(.2,.8,abs(p.z-hem-1.6));
      diffuseColor.rgb=mix(knit,vec3(.84,.855,.86)*(1.-.19*seam),piping);
      vec2 tagUV=vec2(-sign(p.y)*(p.x+38.),p.z-264.+.24*(p.x+38.));
      vec2 tab=abs(tagUV);
      float label=(1.-smoothstep(7.,7.6,tab.x))*(1.-smoothstep(3.9,4.5,tab.y))*outer;
      diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(linerTag,.5+tagUV/vec2(16.,9.)).rgb,label);
     `)
    return
   }
   sh.fragmentShader=varyings+'uniform sampler2D scuffMap,framePrint;uniform vec4 wearOffsets,wearPattern;\n'+sh.fragmentShader
    .replace('#include <color_fragment>',`#include <color_fragment>
     vec3 p=bootP;
     float ax=abs(p.x),ay=abs(p.y);
     vec2 planeUV=p.xz+vec2(.32,.14)*p.y;
     float contactWear=0.;
     ${sole?`
      // Longitudinal soul slides and transverse H-block grinds.
      float down=smoothstep(.04,.77,-bootN.z);
      float soleEdge=smoothstep(24.,31.,ay)*(1.-smoothstep(60.5,65.,p.z));
      float soul=soleEdge*(.55+.45*down);
      float arch=24.1-.0096*p.x*p.x+6.9*smoothstep(16.,21.7,ay);
      float groove=(1.-smoothstep(30.,38.,ax))*(1.-smoothstep(25.,28.,ay))
                   *(1.-smoothstep(.15,3.8,p.z-arch));
      float load=.73+.18*sin(.049*p.x+wearOffsets.x*6.)+.09*cos(.16*p.x+.1*p.y);
      contactWear=max(soul*load,groove*(.57+.43*down));
      vec2 across=vec2(p.y,p.x+.32*p.z);
      vec2 lipUV=vec2(p.x,p.z-arch);
      planeUV=p.z<43.?mix(across,lipUV,smoothstep(18.5,21.5,ay))
                      :vec2(p.x,p.y+sign(p.y)*.65*(p.z-60.));
      diffuseColor.rgb*=1.-.24*smoothstep(42.,60.,p.z)*(1.-smoothstep(22.,30.,ay));
      vec2 printUV=vec2(.5-sign(p.y)*(p.x+62.)/43.,.5+(p.z-77.)/13.);
      float ink=texture2D(framePrint,printUV).a;
      if(ay>48.&&max(abs(printUV.x-.5),abs(printUV.y-.5))<.5)
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.009,.023),ink);
     `:cuff?`
      // The top lip and the ridge just below the buckle protrude first.
      float q=(p.x+81.)/35.;
      float rim=236.+22.*exp(-q*q);
      float outward=smoothstep(.05,.7,sign(p.y)*bootN.y+.65*bootN.z);
      float crown=(1.-smoothstep(1.,10.,rim-p.z))*smoothstep(33.,47.,ay);
      float lip=1.-smoothstep(2.,11.,abs(p.z-211.+.22*(p.x+65.)));
      float ridge=lip*smoothstep(49.,60.,ay);
      float pivot=length(p.xz-vec2(-104.75,144.85));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.039,.039,.043),1.-smoothstep(8.7,9.3,pivot));
      float patchX=p.x+99.-48.*wearOffsets.w;
      float hit=exp(-patchX*patchX/(200.+190.*wearOffsets.y));
      float upperX=p.x+100.-40.*wearOffsets.x;
      float upperHit=exp(-upperX*upperX/(110.+160.*wearOffsets.z));
      contactWear=outward*max(crown*(.14+.92*upperHit),ridge*(.13+.84*hit));
     `:wheel?`
      contactWear=1.-smoothstep(6.,13.,ay);
      planeUV=vec2(atan(p.z,p.x)*29.,p.y);
     `:`
      // The rims of the eyelets are part of the shell in this mesh.
      float eye=min(length(p.xz-vec2(-47.7,169.3)),length(p.xz-vec2(-17.4,150.3)));
      eye=min(eye,min(length(p.xz-vec2(15.,136.2)),length(p.xz-vec2(46.4,126.6))));
      eye=min(eye,length(p.xz-vec2(79.6,121.8)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.023,.024,.029),1.-smoothstep(5.5,6.1,eye));
      vec2 delta=vec2(p.x-22.-47.*wearOffsets.z,p.z-107.+.39*(p.x-44.))/vec2(19.,3.8);
      contactWear=.63*exp(-dot(delta,delta))*smoothstep(33.,49.,ay);
     `}
     vec2 longUV=vec2(planeUV.x,planeUV.y+planeUV.x*wearPattern.x)*vec2(.0029,.014)*wearPattern.z;
     vec2 shortUV=vec2(planeUV.x,planeUV.y+planeUV.x*wearPattern.y)*vec2(.0067,.022);
     float streak=texture2D(scuffMap,longUV+wearOffsets.xy).r;
     float nick=texture2D(scuffMap,shortUV+wearOffsets.zw).r;
     float grit=texture2D(scuffMap,planeUV.yx*vec2(.009,.019)+wearOffsets.wy).r;
     float score=smoothstep(.515,.72,max(streak,nick*.89)+.32*(grit-.46));
     float wear=clamp(contactWear*wearPattern.w,0.,1.);
     ${wheel?`
      diffuseColor.rgb+=vec3(.057,.053,.049)*wear*(.39+.72*score+.48*grit);
     `:`
      // Fine ingrained dust on the lower moulding and the toe.
      float lower=1.-smoothstep(48.,137.,p.z);
      float toeRub=smoothstep(99.,154.,p.x)*smoothstep(.2,.8,abs(bootN.y));
      float grime=clamp(.24*lower+.35*toeRub,0.,1.)*(.25+.75*grit);
      diffuseColor.rgb*=1.-grime*vec3(.46,.51,.58);
      float rubbed=smoothstep(.39,.57,streak+.38*(grit-.46));
      float transfer=wear*clamp(${sole?'.18+.29*rubbed':'.025+.21*rubbed'}+.76*score,0.,1.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.096,.081,.066),transfer);
     `}
    `)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     roughnessFactor=clamp(roughnessFactor+wear*(.29*score-.12+.21*(grit-.45)),.19,.95);
    `)
  }
  m.customProgramCacheKey=()=>'dallas-'+m.name
 }
 const kit={
  Shell:[0xe2dfd8,.45],Cuff:[0xd8d9d4,.41],Liner:[0xffffff,.91],
  Frame:[0xd6d4ce,.48],Strap:[0x1b1b20,.48],Wheel_Core:[0x141519,.35],
  Wheel_Urethane:[0x292a2e,.51],Laces:[0x1c1e26,.86],Metal:[0x454345,.39]
 }
 return {skateFinish,kit}
}
