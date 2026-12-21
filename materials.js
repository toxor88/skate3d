import * as T from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'

// Native maps are shared. Projections below are in metres, not per mesh.
export async function loadMaterials(renderer){
 const textures=new T.TextureLoader()
 const aniso=Math.min(8,renderer.capabilities?.getMaxAnisotropy()??renderer.getMaxAnisotropy())
 async function maps(id,packed){
  const files=await Promise.all((packed?['Diffuse','nor_gl','arm']:['Diffuse','nor_gl']).map(t=>textures.loadAsync('./assets/'+id+'_'+t+'.jpg')))
  for(const t of files){
   t.wrapS=t.wrapT=T.RepeatWrapping
   t.anisotropy=aniso
  }
  const [map,normalMap,arm]=files
  map.colorSpace=T.SRGBColorSpace
  return {map,normalMap,...(packed?{roughnessMap:arm,aoMap:arm}:{})}
 }
 const [floor,rock,stucco,ceramic,hdr,sky,brick,shop,wood]=await Promise.all([
  maps('granite_tile_04',true),maps('granite_tile_03',true),
  maps('grey_plaster_03'),maps('concrete_tile_facade'),
  new HDRLoader().loadAsync('./assets/modern_buildings_2_hdri.hdr'),
  new HDRLoader().loadAsync('./assets/kloofendal_48d_partly_cloudy_puresky_hdri.hdr'),
  textures.loadAsync('./assets/sandstone_brick_wall_01_Diffuse.jpg'),
  maps('painted_metal_shutter'),textures.loadAsync('./assets/wood_shutter_Diffuse.jpg')
 ])
 hdr.mapping=T.EquirectangularReflectionMapping
 sky.mapping=T.EquirectangularReflectionMapping
 wood.colorSpace=T.SRGBColorSpace
 return {floor,rock,stucco,ceramic,hdr,sky,brick,shop,wood}
}

// Contact shade and weathering at plaza scale. Bake once, without the rider.
export function plazaOcclusion(spots){
 const c=document.createElement('canvas')
 c.width=2048;c.height=2048
 const g=c.getContext('2d')
 g.fillStyle='white';g.fillRect(0,0,c.width,c.height)
 g.setTransform(25.6,0,0,25.6,1024,1024)
 function zone(x,z,w,d,r,opacity){
  g.fillStyle='rgba(20,25,32,'+opacity+')'
  g.filter='blur('+(r*25.6)+'px)'
  g.fillRect(x,z,w,d)
 }
 for(const s of spots){
  if(s.rail){
   for(const x of s.supports){
    zone(x-.12,s.z-.16,.24,.32,.065,.66)
    g.fillStyle='rgba(121,61,24,.46)'
    g.filter='blur(0.7px)'
    g.fillRect(x-.1,s.z-.122,.21,.252)
   }
   continue
  }
  for(const [r,a] of [[.38,.26],[.09,.57],[.025,.83]])zone(s.start-.02,s.z-.02,s.end-s.start+.04,s.width+.04,r,a)
 }
 for(const [r,a] of [[1.4,.31],[.2,.64]]){
  zone(26,-23,10,46,r,a);zone(23.2,-5,3,10,r,a)
  zone(-34,-30,5,60,r,a);zone(-32,-29,66,6,r,a);zone(-32,23,66,6,r,a)
 }
 g.filter='none'
 // Break up repeated stone with faint swept marks and repairs.
 let seed=381
 const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 g.lineCap='round'
 for(let i=0;i<3200;i++){
  const x=rand()*65-32,z=rand()*43-22
  g.strokeStyle='rgba(42,35,29,'+(.03+rand()*.16)+')'
  g.beginPath();g.moveTo(x,z);g.lineWidth=.015+rand()*.03
  g.lineTo(x+.04+rand()**5*1.1,z+.13*(rand()-.5));g.stroke()
 }
 const t=new T.CanvasTexture(c)
 t.flipY=false;t.anisotropy=4
 return t
}

export function stoneMaterial(source,kind,shade,spots){
 const tracks=kind==='plaza'?skatingLines(spots):null
 const plaza=kind==='plaza',floor=plaza||kind==='deck',wall=kind==='wall',panel=kind==='panel'
 const m=new T.MeshStandardMaterial({...source,roughness:wall||panel ? .9 : floor ? .88 : .62,
  normalScale:new T.Vector2().setScalar(floor ? .3 : panel ? .24 : .36)})
 m.customProgramCacheKey=()=>kind
 m.onBeforeCompile=shader=>{
  if(plaza)shader.uniforms.plazaShade={value:shade}
  // Both directional lights represent the same sun. Combine their two
  // shadow cascades so the skates still cast a shadow in full daylight.
  if(floor||kind==='granite'||kind==='ledge'||kind==='ramp'){
   const lights=T.ShaderChunk.lights_fragment_begin
   const begin=lights.indexOf('#if ( NUM_DIR_LIGHTS')
   const end=lights.indexOf('#if ( NUM_RECT_AREA_LIGHTS',begin)
   const directional=lights.slice(begin,end)
    .replace('DirectionalLight directionalLight;', 'float visibility=1.; vec3 sunlight=vec3(0.); DirectionalLight directionalLight;')
    .replace('directLight.color *=','visibility = min(visibility,')
    .replace(' : 1.0;',' : 1.0);')
    .replace(/RE_Direct\( directLight,.*?\);/, 'sunlight+=directLight.color;')
    .replace('#pragma unroll_loop_end', '#pragma unroll_loop_end\n directLight.color=sunlight*visibility; RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);')
   shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',lights.slice(0,begin)+directional+lights.slice(end))
  }
  shader.vertexShader='varying vec3 site;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
   #include <uv_vertex>
   vec4 coord=vec4(position,1.);
   vec3 axis=normal;
   #ifdef USE_INSTANCING
    coord=instanceMatrix*coord;
    axis=mat3(instanceMatrix)*normal;
   #endif
   site=(modelMatrix*coord).xyz;
   vec3 n=abs(mat3(modelMatrix)*axis);
   vec2 st=n.y>max(n.x,n.z)?site.xz:n.x>n.z?site.zy:site.xy;
   vMapUv=st/${floor?'vec2(4.5,2.4)':panel?'vec2(7.5,5.)':wall?'vec2(5.,5.)':'vec2(2.4,1.8)'};
   vNormalMapUv=vMapUv;
   #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv=vMapUv;
    vAoMapUv=vMapUv;
   #endif
  `)
  shader.fragmentShader='varying vec3 site;\n'+(plaza?'uniform sampler2D plazaShade;\n':'')+shader.fragmentShader.replace('#include <map_fragment>',`
   vec3 stone=texture2D(map,vMapUv).rgb;
   float luma=dot(stone,vec3(.30,.59,.11));
   ${floor?`
    vec2 slab=floor(vMapUv*5.);
    float tint=fract(sin(dot(slab,vec2(71.37,36.73)))*213.54);
    float wear=texture2D(map,vMapUv*.113+0.38,4.).g;
    diffuseColor.rgb*=mix(vec3(luma),stone,.09)*vec3(1.12,1.23,1.37)*(.8+tint*.16+wear*.8);
    ${plaza?`
     vec3 path=texture2D(tracks,site.xz/vec2(64.,48.)+.5).rgb;
     float grainBreak=clamp(.65+(luma-.13)*3.,.14,1.);
     float blackening=min(.82,path.r*(1.15-.42*grainBreak)+path.g*.95);
     diffuseColor.rgb*=texture2D(plazaShade,site.xz/80.+.5).rgb;
     diffuseColor.rgb*=1.-blackening;
     diffuseColor.rgb*=1.-.105*path.b;
    ` : ''}
   `:wall?`
    float vertical=texture2D(map,vec2((site.x+site.z)*.59,site.y*.046)).r;
    float moulding=mod(site.y-.78,3.);
    float streak=(1.-smoothstep(.0,1.08,3.-moulding))*smoothstep(.15,.55,vertical);
    diffuseColor.rgb*=.44+1.23*luma+.12*vertical-.21*streak;
    diffuseColor.rgb*=mix(.54,1.,smoothstep(0.,3.8,site.y));
   `:panel?`
    vec2 panelUV=vec2((site.z+site.x)*.667,site.y*.8);
    vec2 seam=abs(fract(panelUV+.5)-.5);
    vec2 footprint=max(vec2(.003),fwidth(panelUV));
    vec2 lines=(1.-smoothstep(vec2(0.),.003+footprint,seam))*min(vec2(1.),.012/footprint);
    float joints=max(lines.x,lines.y);
    float streak=texture2D(map,panelUV*vec2(.145,.012)).r;
    diffuseColor.rgb*=(.55+clamp(luma*13.,0.,.39)+streak*.56)*(1.-.21*joints);
    diffuseColor.rgb*=mix(.60,1.,smoothstep(.75,4.,site.y));
   `:`
    diffuseColor.rgb*=mix(vec3(luma),stone,.2)*vec3(.30,.34,.39);
    diffuseColor.rgb*=mix(.24,1.,smoothstep(0.,.16,site.y));
    ${kind==='ramp'?`
     vec2 paving=(site.xz-vec2(18.,8.))/vec2(1.,.75);
     vec2 d=abs(fract(paving+.5)-.5);
     vec2 grout=1.-smoothstep(vec2(.001),.003+fwidth(paving),d);
     float tileTint=fract(sin(dot(floor(paving),vec2(13.15,59.15)))*239.41);
     float wear=texture2D(map,vec2(site.x*.032,site.z*.66+site.x*.021)).r;
     diffuseColor.rgb*=.89+tileTint*.22-max(grout.x,grout.y)*.49+wear*.42;
    ` : ''}
   `}
  `)
  if(plaza){
   shader.uniforms.tracks={value:tracks}
   shader.fragmentShader='uniform sampler2D tracks;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor-.18*path.b+.16*path.r,.26,.95);
   `)
  }
  if(kind==='ledge')applyEdgeWear(shader,shade)
 }
 return m
}

// Depth-based contact shading in view space, before filmic tone mapping.
// The direct renderer remains available on devices without float targets.
export function makeCameraPass(renderer,scene,camera,{samples=2,ao=16}={}){
 if(!renderer.extensions.has('EXT_color_buffer_float'))return ()=>renderer.render(scene,camera)
 const target=new T.WebGLRenderTarget(1,1,{
  type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1),samples:Math.min(samples,renderer.capabilities.maxSamples)
 })
 const size=new T.Vector2()
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:{
   colorImage:{value:target.texture},depthImage:{value:target.depthTexture},
   inverseProjection:{value:camera.projectionMatrixInverse},size:{value:size}
  },
  vertexShader:`
   varying vec2 coord;
   void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}
  `,
  fragmentShader:`
   uniform sampler2D colorImage,depthImage;
   uniform mat4 inverseProjection;
   uniform vec2 size;
   varying vec2 coord;
   vec3 fetchView(vec2 uv){
    float d=texture2D(depthImage,uv).r;
    vec4 p=inverseProjection*vec4(uv*2.-1.,d*2.-1.,1.);
    return p.xyz/p.w;
   }
   void main(){
    vec3 rgb=texture2D(colorImage,coord).rgb;
    vec3 p=fetchView(coord);
    // At depth discontinuities or quantized depth samples the cross product
    // can vanish. Normalizing a zero vector can poison every bloom mip.
    vec3 normalCross=cross(dFdx(p),dFdy(p));
    float normalLength2=dot(normalCross,normalCross);
    vec3 n=normalCross*inversesqrt(max(normalLength2,1.e-20));
    float occ=0.;
    if(-p.z<55.&&-p.z>0.&&normalLength2>1.e-20){
     float radius=clamp(-p.z*.054,.18,1.3);
     float pixels=clamp(radius*size.y/(-p.z*inverseProjection[1][1]*2.),5.,65.);
     vec2 dir=vec2(1.,0.);
     for(int i=0;i<${ao};i++){
      float stepSize=(float(i)+1.)/${ao}.;
      vec2 offset=round((1.+pixels*stepSize*stepSize)*dir)/size;
      vec3 delta=fetchView(coord+offset)-p;
      float len=length(delta);
      float facing=max(0.,dot(n,delta)/max(len,.0001)-.072);
      occ+=facing*(1.-smoothstep(.0,radius,len));
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
     }
    }
    rgb*=clamp(1.-occ*${(2.176/ao).toFixed(6)},.46,1.);
    vec2 ss=coord*2.-1.;
    rgb*=1.025-.078*dot(ss,ss);
    // Keep invalid/overflowed source pixels out of the half-float bloom chain.
    // Comparisons also fail for NaN, unlike clamp().
    rgb=vec3(rgb.r>=0.&&rgb.r<=65504.?rgb.r:0.,
             rgb.g>=0.&&rgb.g<=65504.?rgb.g:0.,
             rgb.b>=0.&&rgb.b<=65504.?rgb.b:0.);
    gl_FragColor=vec4(rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }
  `,
  depthTest:false,depthWrite:false
 }))
 quad.frustumCulled=false
 const screen=new T.OrthographicCamera(-1,1,1,-1,0,1)
 // output: optional HDR target for further passes (no tone mapping is applied then)
 return (output=null,renderSize=null)=>{
  if(renderSize)size.copy(renderSize)
  else if(output)size.set(output.width,output.height)
  else renderer.getDrawingBufferSize(size)
  if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y)
  renderer.setRenderTarget(target)
  renderer.render(scene,camera)
  renderer.setRenderTarget(output)
  renderer.render(quad,screen)
  renderer.setRenderTarget(null)
 }
}

// Seeded marks stay in place across frames, camera moves and page reloads.
function randomSeries(seed){
 return ()=>((seed=seed*16807%2147483647)/2147483647)
}
function wearTexture(width,height){
 const canvas=document.createElement('canvas')
 canvas.width=width
 canvas.height=height
 const map=new T.CanvasTexture(canvas)
 map.flipY=false
 map.anisotropy=8
 map.wrapS=map.wrapT=T.RepeatWrapping
 return [canvas.getContext('2d'),map]
}

// A single-channel abrasion field at several scales. Draw across the seam for
// longitudinal scoring, then break the scored surface up with pits and chips.
let abrasion
export function getAbrasion(){
 if(abrasion)return abrasion
 const [g,map]=wearTexture(2048,256)
 const rand=randomSeries(42064)
 g.fillStyle='#777'
 g.fillRect(0,0,2048,256)
 g.lineCap='round'
 for(let i=0;i<4600;i++){
  const x=rand()*2048,y=rand()*256
  const len=2+rand()**5*510
  const rise=(rand()-.5)*(i%9?3:28)
  g.lineWidth=i<400?1+rand()*12:.45+rand()*1.7
  g.strokeStyle=i%3?'#fff':'#000'
  g.globalAlpha=i<400?.08+rand()*.16:.1+rand()*.48
  g.beginPath()
  for(const a of [x,x-2048]){
   g.moveTo(a,y)
   g.lineTo(a+len,y+rise)
  }
  g.stroke()
 }
 for(let i=0;i<12500;i++){
  const x=rand()*2048,y=rand()*256,r=.3+rand()**9*4
  g.globalAlpha=.2+rand()*.65
  g.fillStyle=i%3?'#171717':'#fff'
  g.fillRect(x,y,r*1.6,r)
 }
 abrasion=map
 return map
}

// World-space rub marks. Red: wheel residue, green: stone fractures,
// blue: polished paths. Keep all three out of the baked lighting map.
export function skatingLines(spots){
 const [g,map]=wearTexture(4096,3072)
 const rand=randomSeries(134767)
 g.fillStyle='black'
 g.fillRect(0,0,4096,3072)
 g.setTransform(64,0,0,64,2048,1536)
 g.lineCap='round'
 g.globalCompositeOperation='lighter'
 function mark(x,z,a,length,curve,width,color,opacity){
  g.save()
  g.translate(x,z)
  g.rotate(a)
  g.lineWidth=width
  const gradient=g.createLinearGradient(0,0,length,0)
  gradient.addColorStop(0,'transparent')
  gradient.addColorStop(.19,color)
  gradient.addColorStop(.75,color)
  gradient.addColorStop(1,'transparent')
  g.strokeStyle=gradient
  g.globalAlpha=opacity
  g.beginPath()
  g.moveTo(0,0)
  g.quadraticCurveTo(length*.57,curve,length,curve*.6)
  g.stroke()
  g.restore()
 }
 for(const o of spots){
  for(const dir of [-1,1]){
   const edge=o.z+(dir>0&&!o.rail?o.width:0)
   for(let j=0;j<20;j++){
    const x=o.start-3+rand()*(o.end-o.start+3)
    mark(x,edge+dir*(.05+rand()*.3),0,1.3+rand()*4,.18*rand(),.1+rand()*.18,'blue',.13)
   }
   for(const end of [o.start,o.end]){
    for(let i=0;i<34;i++){
     const x=end+(end===o.start?-1:1)*(.22+rand()**2*4.4)
     const z=edge+dir*(.07+rand()**2*1.55)
     const length=.12+rand()**2*1.37
     const angle=(rand()-.5)*.8,curve=(rand()-.5)*length*.42
     for(let k=0;k<3;k++){
      mark(x+.018*k,z+.006*k,angle,length,curve,.009+rand()*.012,'red',rand()*.42)
     }
    }
   }
  }
 }
 for(let i=0;i<186;i++){
  mark(18+rand()*5,rand()*8-4,rand()*.9-.45,.22+rand()*1.1,rand()*.28,.018,'red',.11+rand()*.41)
 }
 // Hairline fractures starting at slab joints, with small secondary branches.
 function fracture(x,z,dir,steps,size){
  g.strokeStyle='#00ff00'
  g.lineWidth=size
  g.globalAlpha=.74
  g.beginPath();g.moveTo(x,z)
  let branch
  for(let i=0;i<steps;i++){
   const h=.01+rand()*.044,a=dir+(rand()-.5)*1.84
   x+=Math.cos(a)*h;z+=Math.sin(a)*h
   g.lineTo(x,z)
   if(i===5)branch=[x,z]
  }
  g.stroke()
  if(steps>10)fracture(...branch,dir+(rand()<.5?1:-1),6,.006)
 }
 for(let i=0;i<154;i++)fracture((Math.floor(rand()*63)-30)*.9,(Math.floor(rand()*78)-39)*.48,rand()*6.28,7+Math.floor(rand()*14),.008+rand()*.008)
 for(let i=0;i<8500;i++){
  const x=rand()*60-29,z=rand()*40-20,r=.005+rand()**6*.039
  g.fillStyle='red';g.globalAlpha=.36+rand()*.63
  g.beginPath();g.ellipse(x,z,r,r*.75,rand()*3,0,Math.PI*2);g.fill()
 }
 return map
}

// Rust halos around bolt heads and welds on a 16 by 22 cm plate.
export function mountFinish(){
 const [g,map]=wearTexture(256,256)
 const rand=randomSeries(4556)
 g.fillStyle='#857d74'
 g.fillRect(0,0,256,256)
 for(const [x,y] of [[40,32],[216,32],[40,224],[216,224],[128,128]]){
  const ring=g.createRadialGradient(x,y,3,x,y,x===128?64:32)
  ring.addColorStop(0,'#2c2523')
  ring.addColorStop(.4,'#814226bc')
  ring.addColorStop(1,'#99523b00')
  g.fillStyle=ring;g.fillRect(x-64,y-64,128,128)
 }
 for(let i=0;i<19000;i++){
  const x=rand()*256,y=rand()*256
  g.fillStyle=i%2?'#362313':'#ceb5a4'
  g.globalAlpha=rand()*.63
  g.fillRect(x,y,1+rand()**7*4,1+rand()**8*4)
 }
 map.colorSpace=T.SRGBColorSpace
 return new T.MeshStandardMaterial({map,metalness:.47,roughness:.65,bumpMap:map,bumpScale:.00012})
}

// Wear on the upper arc is linear. Exposed primer and small rust pits are
// concentrated under the handrail and above the base plates.
export function railFinish(){
 const steel=new T.MeshStandardMaterial({color:0xffffff,metalness:.78,roughness:.43})
 steel.onBeforeCompile=shader=>{
  shader.uniforms.scoring={value:getAbrasion()}
  shader.vertexShader='varying vec3 localRail; varying vec2 railUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   localRail=position;
   railUV=uv;
  `)
  shader.fragmentShader='uniform sampler2D scoring; varying vec3 localRail; varying vec2 railUV;\n'+shader.fragmentShader
   .replace('#include <color_fragment>',`
    #include <color_fragment>
    float along=localRail.y;
    float crown=localRail.x/.033;
    float scratch=texture2D(scoring,vec2(along*.31,railUV.x*2.)).r;
    float pit=texture2D(scoring,vec2(railUV.x*1.5,along*1.7)).r;
    float aged=texture2D(scoring,vec2(railUV.x*.24,along*.137)).r;
    float rub=smoothstep(.25,.97,crown+(aged-.5)*1.24+(scratch-.5)*.92+(pit-.5)*.4);
    float gouge=smoothstep(.54,.77,scratch)*smoothstep(-.55,.42,crown);
    float grain=texture2D(scoring,vec2(along*1.72+railUV.x,railUV.x*.93+along*2.7)).r;
    float oxide=(1.-rub)*smoothstep(.52,.81,pit*.46+aged*.26+grain*.28+(grain-.5)*.49);
    vec3 base=mix(vec3(.051,.069,.083),vec3(.21,.26,.29),clamp(scratch+.4*aged-.23,0.,1.));
    diffuseColor.rgb=mix(base,vec3(.47,.49,.50)*(.37+scratch*1.22),rub);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.72,.68),gouge);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.087,.032),oxide);
   `)
   .replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=clamp(.53-.30*rub-.11*gouge+.24*oxide+(pit-.5)*.28,.15,.86);
   `)
   .replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    metalnessFactor=mix(.53,.87,rub)*(1.-oxide);
   `)
 }
 return steel
}

function applyEdgeWear(shader,halfSize){
 shader.uniforms.blockHalf={value:halfSize}
 shader.uniforms.scrapes={value:getAbrasion()}
 shader.vertexShader='varying vec3 blockLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
  #include <begin_vertex>
  blockLocal=position;
 `)
 shader.fragmentShader='varying vec3 blockLocal; uniform vec3 blockHalf; uniform sampler2D scrapes;\n'+shader.fragmentShader
  .replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   vec3 gap=max(blockHalf-abs(blockLocal),vec3(0.));
   float along=blockHalf.x>blockHalf.z?site.x:site.z;
   float down=blockHalf.y-blockLocal.y;
   float inset=min(gap.x,gap.z);
   float distToLip=length(vec2(inset,down));
   float lane=site.x+site.z;
   float scuff=texture2D(scrapes,vec2(lane*.237,(down-inset)*4.7+site.y*.13)).r;
   float nick=texture2D(scrapes,vec2((inset+down)*6.,lane*1.32)).r;
   float cloud=texture2D(map,vec2(lane*.36,site.y*.7),3.).r;
   float chipped=smoothstep(.43,.88,nick+cloud*.3);
   float band=1.-smoothstep(.005,.042+.024*chipped,distToLip);
   float lip=1.-smoothstep(.008,.015+.009*chipped,distToLip);
   float localUse=.18+.82*smoothstep(.38,.62,texture2D(scrapes,vec2(lane*.081,site.y*.25),2.).r+cloud*.20);
   float polished=localUse*band*clamp(.17+.71*scuff+.58*cloud+.29*nick,0.,1.);
   float wax=localUse*(1.-smoothstep(.015,.16,distToLip))*smoothstep(.11,.47,scuff+cloud*.3);
   float grooves=smoothstep(.56,.85,scuff)*band*localUse;
   float joint=(1.-smoothstep(.0008,.004+fwidth(along),abs(fract(along/1.6+.5)-.5)*1.6))*min(1.,.013/max(fwidth(along),.001));
   float drip=texture2D(scrapes,vec2(site.y*.24,lane*.63)).r;
   float dirt=smoothstep(.51,.91,drip+cloud*.4)*smoothstep(.03,.20,down);
   diffuseColor.rgb*=1.-.52*wax-.29*dirt;
   diffuseColor.rgb+=vec3(.135,.131,.12)*(polished*.36+lip*chipped*localUse+grooves*.8);
   diffuseColor.rgb*=1.-.62*joint*(1.-lip);
   roughnessFactor=clamp(.205+roughnessFactor-.28*polished-.10*wax+.16*chipped,.16,.89);
  `)
}

// Dallas rendering profiles and surface effects
// Budget in megapixels, shadow atlas sizes, texture filtering, MSAA, AO taps,
// grass coverage and grass visibility distance (metres).
const presets={
 low:       [1.05,1024,0,   2,0,0, .24,12],
 medium:    [1.65,2048,0,   4,0,8, .52,21],
 high:      [2.4, 3072,0,   8,2,12,.8, 32],
 ultra:     [3.7, 4096,1024,8,4,16,1,  45],
 cinematic: [8.3, 4096,2048,16,4,24,1, 90]
}
export function quality(params){
 const requested=params.get('quality')?.toLowerCase()
 const name=Object.hasOwn(presets,requested)?requested:'high'
 const [mp,shadow,detail,aniso,samples,ao,grass,range]=presets[name]
 const selector=document.querySelector('#quality')
 selector.value=name
 selector.onchange=()=>{
  const url=new URL(location.href)
  url.searchParams.set('quality',selector.value)
  location.assign(url)
 }
 let scale=1,start=0,count=0,fast=0
 const adaptive=!['t','profile','cmp'].some(k=>params.has(k))&&name!=='cinematic'&&params.get('dynamic')!=='0'
 function adapt(now,resize,target){
  if(!adaptive)return
  if(!start||now-start>3000){start=now;count=0;return}
  count++
  if(now-start<1500)return
  const fps=count*1000/(now-start)
  fast=fps>target*.985?fast+1:0
  // Recover in four increments after sustained headroom, without oscillating on a single fast window.
  const next=scale+(fps<target*.88?-.075:fast>=3?.075:0)
  const old=scale
  scale=Math.min(1,Math.max(.7,next))
  if(scale!==old){resize();fast=0}
  start=now;count=0
 }
 const baseRatio=()=>Math.min(2,devicePixelRatio*(name==='cinematic'?1.5:1),Math.sqrt(mp*1e6/(Math.max(1,innerWidth)*Math.max(1,innerHeight))))
 const ratio=()=>scale*baseRatio()
 return {name,shadow,detail,aniso,samples,ao,grass,range,adapt,ratio,baseRatio}
}

// One metric wear field shared by concrete and asphalt. R = fissures,
// G = rubber transfer, B = repairs. No additional transparent ground draws.
export function wearField(anisotropy){
 const canvas=document.createElement('canvas'),size=2048
 canvas.width=canvas.height=size
 const g=canvas.getContext('2d')
 let seed=8147
 const rand=()=>(seed=seed*16807%2147483647)/2147483647
 g.fillStyle='black'
 g.fillRect(0,0,size,size)
 g.globalCompositeOperation='lighter'
 g.lineCap='round'
 function fissure(x,y,angle,n,width){
  g.strokeStyle='rgba(255,0,0,.76)'
  g.lineWidth=width
  for(let i=0;i<n;i++){
   angle+=(rand()-.5)*1.24
   const length=3+rand()*12
   g.beginPath();g.moveTo(x,y)
   x+=length*Math.cos(angle);y+=length*Math.sin(angle)
   g.lineTo(x,y);g.stroke()
   if(width>1.2&&rand()<.09)fissure(x,y,angle+1.1,5+rand()*10,.91)
  }
 }
 for(let i=0;i<38;i++)fissure(220+rand()*1600,200+rand()*1640,rand()*6.28,7+rand()**2*46,1+rand()*1.7)
 for(let i=0;i<75;i++){
  g.save()
  g.translate(180+rand()*1640,180+rand()*1640)
  g.rotate(rand()*6.28)
  const len=26+rand()*109
  for(let j=0;j<7;j++){
   const h=rand()*6
   g.strokeStyle='rgba(0,255,0,.18)'
   g.lineWidth=.6+rand()*1.5
   g.beginPath();g.moveTo(rand()*14,h);g.quadraticCurveTo(len*.5,h-3,len-rand()*12,h+12);g.stroke()
  }
  g.restore()
 }
 for(let i=0;i<9;i++){
  const x=260+rand()*1520,y=220+rand()*1600
  g.beginPath()
  for(let j=0;j<60;j++){
   const a=j*Math.PI/30,r=.86+rand()*.16+.12*Math.sin(a*4)
   g.lineTo(x+Math.cos(a)*143*r,y+Math.sin(a)*82*r)
  }
  g.closePath()
  g.fillStyle='rgba(0,0,255,.62)';g.fill()
  g.lineWidth=4;g.strokeStyle='blue';g.stroke()
 }
 const map=new T.CanvasTexture(canvas)
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.anisotropy=anisotropy
 return {value:map}
}

// Low-density airborne motes. Only catch the sun looking into the light.
export function motes(scene,dir,clock){
 let seed=38
 const rand=()=>(seed=seed*16807%2147483647)/2147483647
 const positions=[]
 for(let i=0;i<760;i++)positions.push((rand()-.5)*16,(rand()-.5)*6,(rand()-.5)*16)
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 const points=new T.Points(geo,new T.ShaderMaterial({
  uniforms:{clock,sunlight:{value:dir}},
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
   uniform float clock;uniform vec3 sunlight;
   varying float opacity;
   void main(){
    vec3 p=position+vec3(clock*.17,.14*sin(position.z+clock*.6),clock*.058);
    vec3 extent=vec3(16.,6.,16.);
    vec3 d=mod(p-cameraPosition+extent*.5,extent)-extent*.5;
    float l=length(d);
    opacity=.21*smoothstep(.57,.98,dot(normalize(d),sunlight))*smoothstep(.6,1.4,l)*(1.-smoothstep(3.,7.,l))*(1.-smoothstep(1.7,2.95,abs(d.y)));
    gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+d,1.);
    gl_PointSize=clamp(4./max(l,.2),1.,3.);
   }`,
  fragmentShader:`
   varying float opacity;
   void main(){
    gl_FragColor=vec4(1.,.79,.51,opacity*(1.-smoothstep(.05,.5,length(gl_PointCoord-.5))));
   }`
 }))
 points.frustumCulled=false
 scene.add(points)
}

// A short, fixed-size spray from the wheel contact patch on a hard landing.
// No sparks: these skates slide on polymer plates, not steel-to-steel.
export function landingDust(scene,clock){
 const count=26
 const data=new T.BufferAttribute(new Float32Array(count*3),3)
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',data)
 const mat=new T.PointsMaterial({color:0xc2a78a,size:.009,transparent:true,opacity:0,depthWrite:false})
 const points=new T.Points(geo,mat)
 points.visible=false
 points.frustumCulled=false
 scene.add(points)
 let born=-1,intensity=0,heading=0
 return (state,ground)=>{
  if(state.mode==='ground'&&state.impact>.84&&state.speed>1&&clock.value-born>.4){
   const {x,y,z}=state
   born=clock.value-(.95-state.impact)
   heading=state.heading
   points.position.set(x,y+.008,z)
   intensity=Math.min(1,state.speed/6)*(ground==='grass'?1:ground==='path'?.52:.31)
  }
  const t=clock.value-born
  points.visible=t>=0&&t<.36
  if(!points.visible)return
  const c=Math.cos(heading),s=Math.sin(heading)
  for(let i=0;i<count;i++){
   const k=i/(count-1),side=i%2?1:-1
   const x=(k-.5)*.24+t*(.29+Math.sin(i*31.7)*.67)
   const z=side*(.104+t*(.12+.55*k))
   data.setXYZ(i,c*x-s*z,Math.max(0,t*(.35+.76*k-3.1*t)),s*x+c*z)
  }
  data.needsUpdate=true
  mat.opacity=intensity*(1-t/.36)
 }
}
