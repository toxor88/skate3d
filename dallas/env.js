import * as T from 'three'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
import {makeCameraPass,quality} from '../materials.js'

const {max,min}=Math

/**
 * Renderer, scene, cameras, post-processing targets, lighting toggles and the
 * texture helpers. Creating it touches the DOM (canvas, header controls) and
 * patches Three's shadow shader once.
 */
export function createEnv(params,wet){
 const qualityLevel=quality(params)
 // Retain the last presented frame between capped animation callbacks.
 const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
 document.body.append(renderer.domElement)
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.toneMappingExposure=1.04
 renderer.autoClear=false
 const scene=new T.Scene()
 const camA=new T.PerspectiveCamera(52,1,.12,600),camB=camA.clone()
 const message=document.querySelector('main')
 // Single view: depth-based contact shading + vignette (same pass as the MACBA level).
 const post=qualityLevel.ao?makeCameraPass(renderer,scene,camA,qualityLevel):null
 // Then HDR bloom (bright sky, sun glints on the rail) and a late-afternoon grade:
 // calmer greens, warm highlights, cool shadows, a touch more contrast.
 const hdrOK=renderer.extensions.has('EXT_color_buffer_float')
 const effects={taa:false,gi:false,cut:true,rider:new T.Vector3()}
 const available=hdrOK&&!!qualityLevel.samples&&!params.has('cmp')&&!['ao','none'].includes(params.get('post'))
 const effectMenu=document.createElement('select')
 effectMenu.id='effects'
 effectMenu.title='Temporális élsimítás és képernyőtérből számolt indirekt fény'
 effectMenu.setAttribute('aria-label',effectMenu.title)
 for(const [value,title] of [['both','MSAA + TAA + SSGI'],['taa','MSAA + TAA'],['gi','MSAA + SSGI'],['off','MSAA']]){
  effectMenu.add(new Option(title,value))
 }
 function setEffects(taa,gi){
  effects.taa=available&&taa
  effects.gi=available&&gi
  effects.cut=true
  effectMenu.value=effects.taa?(effects.gi?'both':'taa'):(effects.gi?'gi':'off')
 }
 setEffects(params.get('taa')!=='0',params.get('gi')!=='0')
 if(available){
  document.querySelector('header').append(effectMenu)
  effectMenu.onchange=()=>{
   const mode=effectMenu.value
   setEffects(mode==='both'||mode==='taa',mode==='both'||mode==='gi')
   const url=new URL(location.href)
   url.searchParams.set('taa',Number(effects.taa))
   url.searchParams.set('gi',Number(effects.gi))
   history.replaceState(null,'',url)
   effectMenu.blur()
  }
 }
 // BasicShadowMap exposes unfiltered depth. Keep the hardware PCF path intact
 // when disabled. Dallas uses only orthographic directional shadow cameras.
 const chunk=T.ShaderChunk.shadowmap_pars_fragment
 const basic=/float depth = texture2D\( shadowMap, shadowCoord.xy \).r;[\s\S]*?#endif/
 const basicBranch=chunk.lastIndexOf('float getShadow(',chunk.search(basic))
 if(!basic.test(chunk)||basicBranch<0)throw Error('Three.js shadow shader changed')
 // Interpolate comparison results, never raw depths across silhouettes.
 // Return covered fraction and its weighted blocker distance together.
 const shadowFilter=`
  vec2 dallasShadowTap(sampler2D depths,vec2 uv,vec2 size,float receiver){
   vec2 p=uv*size-.5;
   vec2 f=fract(p);
   vec2 centre=(floor(p)+.5)/size;
   vec2 stepUV=1./size;
   vec4 gap=receiver-vec4(
    textureLod(depths,centre,0.).r,
    textureLod(depths,centre+vec2(stepUV.x,0.),0.).r,
    textureLod(depths,centre+vec2(0.,stepUV.y),0.).r,
    textureLod(depths,centre+stepUV,0.).r);
   vec4 weights=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
   vec4 covered=weights*smoothstep(vec4(0.),vec4(.00004),gap);
   return vec2(dot(covered,vec4(1.)),dot(covered,gap));
  }
 `
 T.ShaderChunk.shadowmap_pars_fragment=chunk.slice(0,basicBranch)+shadowFilter+chunk.slice(basicBranch).replace(basic,`
  #ifdef LEAF_SHADOW
  shadow=1.-dallasShadowTap(shadowMap,shadowCoord.xy,shadowMapSize,shadowCoord.z).x;
  #else
  float receiver=shadowCoord.z;
  bool closeMap=shadowRadius<1.5;
  vec2 span=closeMap?vec2(3.2):vec2(48.,44.);
  float depthRange=closeMap?15.9:89.;
  vec2 texel=1./shadowMapSize;
  float search=closeMap?.012:.087;
  // Fixed orientation in light space, independent of screen pixels and TAA.
  vec2 dir=vec2(1.,0.);
  mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
  vec2 blockers=vec2(0.);
  for(int i=0;i<8;i++){
   float r=float(i)/7.;
   blockers+=dallasShadowTap(shadowMap,shadowCoord.xy+dir*r*r*search/span,shadowMapSize,receiver);
   dir=turn*dir;
  }
  if(blockers.x>0.){
   float separation=depthRange*blockers.y/max(blockers.x,.25);
   vec2 radius=min(vec2(search)/span,.6*texel+separation*.009/span);
   float covered=0.;
   for(int i=0;i<12;i++){
    vec2 offset=dir*sqrt((float(i)+.5)/12.)*radius;
    covered+=dallasShadowTap(shadowMap,shadowCoord.xy+offset,shadowMapSize,receiver).x;
    dir=turn*dir;
   }
   shadow=1.-covered/12.;
  }
  #endif
 `)
 // A fixed PCF disk also keeps the default path independent of screen noise.
 T.ShaderChunk.shadowmap_pars_fragment=T.ShaderChunk.shadowmap_pars_fragment.replace(
  'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;', 'float phi = 0.785398;')
 // Foliage is too busy to show a soft penumbra: materials that define LEAF_SHADOW read the map once.
 const soft=/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0[\s\S]*?\) \* 0\.2;/
 if(!soft.test(T.ShaderChunk.shadowmap_pars_fragment))throw Error('Three.js shadow shader changed')
 T.ShaderChunk.shadowmap_pars_fragment=T.ShaderChunk.shadowmap_pars_fragment.replace(soft,taps=>`
  #ifdef LEAF_SHADOW
   shadow=texture(shadowMap,shadowCoord.xyz);
  #else
   ${taps}
  #endif`)
 const lighting=document.createElement('div')
 lighting.id='lighting'
 const ssrEnabled={value:false}
 function toggle(name,title,enabled){
  const label=document.createElement('label'),input=document.createElement('input')
  input.type='checkbox'
  input.disabled=!enabled
  label.title=title
  label.append(input,name.toUpperCase())
  lighting.append(label)
  input.onchange=()=>{
   setLighting(ssrBox.checked,pcssBox.checked)
   const url=new URL(location.href)
   url.searchParams.set(name,Number(input.checked))
   history.replaceState(null,'',url)
   input.blur()
  }
  return input
 }
 const ssrBox=toggle('ssr',available?'Valós idejű tükröződések':'Magas vagy jobb minőség és HDR utómunka szükséges',available)
 const pcssBox=toggle('pcss','Távolsággal lágyuló árnyékok',true)
 function setLighting(ssr,pcss){
  ssrEnabled.value=effects.ssr=ssrBox.checked=available&&ssr
  pcssBox.checked=pcss
  effects.cut=true
  const type=pcss?T.BasicShadowMap:T.PCFShadowMap
  renderer.shadowMap.type=type
 }
 // Soft shadows are the default wherever the full post-processing runs (High and up).
 // Puddles need the reflections of the camera pass, so SSR is on after rain.
 setLighting(params.has('ssr')?params.get('ssr')==='1':wet,params.has('pcss')?params.get('pcss')==='1':available)
 document.querySelector('header').append(lighting)
 const hdr=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
 const bloom=new UnrealBloomPass(new T.Vector2(1,1),.145,.55,1.24)
 // Limit the energy dispersed by sharp metal highlights without clipping the HDR scene.
 const bright=bloom.materialHighPassFilter
 bright.fragmentShader=bright.fragmentShader.replace('float v = luminance( texel.xyz );',`
  float v=luminance(texel.xyz);
  texel.rgb*=4./(4.+v);
 `)
 const gradeQuad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:{image:{value:hdr.texture}},
  vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
   uniform sampler2D image;
   varying vec2 coord;
   void main(){
    gl_FragColor=vec4(texture2D(image,coord).rgb,1.);
    #include <tonemapping_fragment>
    vec3 g=clamp(gl_FragColor.rgb,0.,1.);
    float l=dot(g,vec3(.2126,.7152,.0722));
    g=mix(vec3(l),g,.935);
    g*=mix(vec3(.895,.99,1.12),vec3(1.018,1.005,.982),smoothstep(.025,.55,l));
    vec3 s=sqrt(g);
    g=mix(s,s*s*(3.-2.*s),.10);
    gl_FragColor.rgb=g*g+vec3(.001,.0015,.002)*(1.-l);
    #include <colorspace_fragment>
   }`,
  depthTest:false,depthWrite:false
 }))
 gradeQuad.frustumCulled=false
 const screenCam=new T.OrthographicCamera(-1,1,1,-1,0,1),bufferSize=new T.Vector2(),internalSize=new T.Vector2()
 message.textContent='Dallas Kink · betöltés…'

 const tex=new T.TextureLoader()
 const aniso=min(qualityLevel.aniso,renderer.capabilities.getMaxAnisotropy())
 function repeat(t,srgb){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=aniso;if(srgb)t.colorSpace=T.SRGBColorSpace;return t}
 // Source scans are measured in metres per tile. The packed ARM map stores
 // occlusion in red and roughness in green. All data maps stay in linear space.
 async function scan(name,metres,packed=false){
  const load=async key=>{
   const t=repeat(await tex.loadAsync('./assets/'+name+'_'+key+'_1k.jpg'),key==='Diffuse')
   t.repeat.setScalar(1/metres)
   return t
  }
  const [map,normalMap,arm]=await Promise.all([load('Diffuse'),load('nor_gl'),packed?load('arm'):null])
  return arm?{map,normalMap,roughnessMap:arm,aoMap:arm,aoMapIntensity:.7}:{map,normalMap}
 }
 function canvasTexture(w,h,paint){
  const c=document.createElement('canvas');c.width=w;c.height=h
  paint(c.getContext('2d'),w,h)
  return repeat(new T.CanvasTexture(c),true)
 }
 return {qualityLevel,renderer,scene,camA,message,post,hdrOK,effects,available,setEffects,lighting,ssrEnabled,toggle,pcssBox,setLighting,hdr,bloom,bright,gradeQuad,screenCam,tex,aniso,repeat,scan,camB,bufferSize,internalSize,canvasTexture}
}
