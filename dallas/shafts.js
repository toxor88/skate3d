// @ts-check
import * as T from 'three'

/** Samples along each view ray. */
const STEPS=/** @type {Record<string,number>} */({high:16,ultra:24,cinematic:40})

const vertexShader='varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}'
/** @param {T.ShaderMaterialParameters} o */
const pass=o=>new T.ShaderMaterial({vertexShader,depthTest:false,depthWrite:false,toneMapped:false,...o})

/**
 * Light shafts: sunlight scattered by the haze, blocked where the sun's shadow map says the air
 * is in shade. Marched at half resolution, smoothed along equal depths and added to the HDR image.
 * Air outside the shadow map counts as lit, so its border never shows.
 * @param {object} o
 * @param {T.WebGLRenderer} o.renderer
 * @param {T.DirectionalLight} o.sun
 * @param {T.Vector3} o.sunDir
 * @param {string} o.quality
 * @param {[number,number,number]} o.color  brightness of the lit haze
 * @param {T.Texture} o.depth  depth of the finished scene, same size as the output
 */
export function createShafts({renderer,sun,sunDir,quality,color,depth}){
 const steps=STEPS[quality]??16
 const options={type:T.HalfFloatType,format:T.RGFormat,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter}
 const raw=new T.WebGLRenderTarget(1,1,options),smooth=new T.WebGLRenderTarget(1,1,options)
 const toBeam=new T.Matrix4()
 const march=pass({
  uniforms:{depthImage:{value:depth},shadowMap:{value:null},unproject:{value:new T.Matrix4()},toBeam:{value:toBeam},
   eye:{value:new T.Vector3()},forward:{value:new T.Vector3()},sunDir:{value:sunDir}},
  fragmentShader:`
   uniform sampler2D depthImage;
   #ifdef COMPARE
    uniform highp sampler2DShadow shadowMap;
   #else
    uniform sampler2D shadowMap;
   #endif
   uniform mat4 unproject,toBeam;
   uniform vec3 eye,forward,sunDir;
   varying vec2 coord;
   const float DENSITY=.016,REACH=48.;
   float lit(vec3 p){
    #ifdef COMPARE
     return texture(shadowMap,p);
    #else
     return step(p.z,textureLod(shadowMap,p.xy,0.).r);
    #endif
   }
   void main(){
    vec4 far=unproject*vec4(coord*2.-1.,textureLod(depthImage,coord,0.).r*2.-1.,1.);
    vec3 ray=far.xyz/far.w-eye;
    float away=length(ray);
    ray/=away;
    float end=min(away,REACH);
    // The part of the ray inside the shadow map's box.
    vec3 a=(toBeam*vec4(eye,1.)).xyz,b=mat3(toBeam)*ray;
    b=mix(b,vec3(1e-6),lessThan(abs(b),vec3(1e-6)));
    vec3 t0=-a/b,t1=(1.-a)/b,lo=min(t0,t1),hi=max(t0,t1);
    float from=max(0.,max(lo.x,max(lo.y,lo.z))),to=min(end,min(hi.x,min(hi.y,hi.z)));
    float shade=0.;
    if(to>from){
     // Every pixel of a 4 x 4 block starts at another offset; the smoothing pass averages the block.
     ivec2 c=ivec2(gl_FragCoord.xy)&3;
     int order=((c.x^c.y)&1)*8+(c.y&1)*4+(((c.x^c.y)>>1)&1)*2+((c.y>>1)&1);
     float offset=(float(order)+.5)/16.,len=(to-from)/${steps}.;
     for(int i=0;i<${steps};i++){
      float t=from+(float(i)+offset)*len;
      vec3 p=a+b*t;
      vec2 edge=smoothstep(vec2(0.),vec2(.08),min(p.xy,1.-p.xy));
      shade+=(1.-lit(p))*edge.x*edge.y*exp(-DENSITY*t);
     }
     shade*=len*DENSITY;
    }
    // Haze droplets throw most of the light forwards: strongest when looking towards the sun.
    const float g=.7;
    float phase=(1.-g*g)/pow(1.+g*g-2.*g*dot(ray,sunDir),1.5);
    float light=max(0.,1.-exp(-DENSITY*end)-shade)*phase;
    // The haze lies near the ground, and the photographed sky already contains its own.
    light*=mix(1.,.3,smoothstep(.04,.42,ray.y))*(away>300.?.55:1.);
    gl_FragColor=vec4(light,min(away*dot(ray,forward),6e4),0.,1.);
   }`
 })
 const blur=pass({
  uniforms:{image:{value:raw.texture}},
  fragmentShader:`
   uniform sampler2D image;
   void main(){
    ivec2 at=ivec2(gl_FragCoord.xy),last=textureSize(image,0)-1;
    float here=texelFetch(image,at,0).g;
    vec2 sum=vec2(0.);
    for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){
     vec2 s=texelFetch(image,clamp(at+ivec2(x,y),ivec2(0),last),0).rg;
     float w=1./(1.+60.*abs(s.g-here)/max(here,.1));
     sum+=vec2(s.r,1.)*w;
    }
    gl_FragColor=vec4(sum.x/sum.y,here,0.,1.);
   }`
 })
 const add=pass({
  uniforms:{image:{value:smooth.texture},depthImage:{value:depth},unprojectZ:{value:new T.Vector2()},tint:{value:new T.Color()}},
  transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,
  fragmentShader:`
   uniform sampler2D image,depthImage;
   uniform vec2 unprojectZ;
   uniform vec3 tint;
   varying vec2 coord;
   void main(){
    float here=min(1./(unprojectZ.x*(textureLod(depthImage,coord,0.).r*2.-1.)+unprojectZ.y),6e4);
    ivec2 last=textureSize(image,0)-1;
    vec2 p=coord*vec2(last+1)-.5,f=fract(p);
    ivec2 base=ivec2(floor(p));
    vec2 sum=vec2(0.);
    // Bilinear, but only between samples of the same surface.
    for(int i=0;i<4;i++){
     ivec2 o=ivec2(i&1,i>>1);
     vec2 s=texelFetch(image,clamp(base+o,ivec2(0),last),0).rg,k=mix(1.-f,f,vec2(o));
     float w=(k.x*k.y+.002)/(1.+60.*abs(s.g-here)/max(here,.1));
     sum+=vec2(s.r,1.)*w;
    }
    gl_FragColor=vec4(tint*sum.x/sum.y,0.);
   }`
 })
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),march),screen=new T.OrthographicCamera(-1,1,1,-1,0,1)
 quad.frustumCulled=false
 /** @param {T.ShaderMaterial} material @param {T.WebGLRenderTarget} target */
 const draw=(material,target)=>{quad.material=material;renderer.setRenderTarget(target);renderer.render(quad,screen)}
 const colour=new T.Color(...color)
 return {
  enabled:true,
  /**
   * Adds the shafts to a finished HDR image.
   * @param {T.WebGLRenderTarget} output
   * @param {T.PerspectiveCamera} camera
   * @param {number} sunlight  share of the sun that clouds let through
   */
  render(output,camera,sunlight){
   const map=sun.shadow.map
   if(!this.enabled||!map?.depthTexture)return
   const w=Math.ceil(output.width/2),h=Math.ceil(output.height/2)
   if(raw.width!==w||raw.height!==h){raw.setSize(w,h);smooth.setSize(w,h)}
   // The PCF shadow map only answers comparisons, the PCSS one holds plain depth.
   const compare=!!map.depthTexture.compareFunction
   if(compare!==!!march.defines.COMPARE){
    if(compare)march.defines.COMPARE=1
    else delete march.defines.COMPARE
    march.needsUpdate=true
   }
   const u=march.uniforms,inverse=camera.projectionMatrixInverse
   u.shadowMap.value=map.depthTexture
   u.unproject.value.multiplyMatrices(camera.matrixWorld,inverse)
   u.eye.value.setFromMatrixPosition(camera.matrixWorld)
   camera.getWorldDirection(u.forward.value)
   toBeam.copy(sun.shadow.matrix)
   add.uniforms.unprojectZ.value.set(inverse.elements[11],inverse.elements[15])
   add.uniforms.tint.value.copy(colour).multiplyScalar(sunlight)
   const clear=renderer.autoClear
   renderer.autoClear=false
   draw(march,raw)
   draw(blur,smooth)
   draw(add,output)
   renderer.autoClear=clear
   renderer.setRenderTarget(null)
  },
  dispose(){
   raw.dispose();smooth.dispose();quad.geometry.dispose()
   for(const m of [march,blur,add])m.dispose()
  }
 }
}
