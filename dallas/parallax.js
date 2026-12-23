// @ts-check
import * as T from 'three'

/** Steps along the view ray, and the distance in metres at which the effect has faded out. */
const PROFILES=/** @type {Record<string,[number,number]>} */({high:[12,11],ultra:[18,16],cinematic:[28,24]})
/** @param {string} name  quality profile @returns {[number,number]|undefined} */
export const parallaxProfile=name=>PROFILES[name]

/**
 * Parallax occlusion mapping for the horizontal asphalt: the view ray is followed into a height
 * field made of the scan's displacement map and the painted cracks, so both get real depth close
 * to the camera. The mesh itself is the highest level, which keeps the skates on the surface.
 * Call it last in onBeforeCompile: it rewrites the texture reads that the other code added.
 * @param {{uniforms:Record<string,{value:any}>,fragmentShader:string}} sh  needs vWp, wearField and sn() (surfaceLook)
 * @param {object} o
 * @param {T.Texture} o.relief  displacement map, same tiling as the colour map
 * @param {number} o.metres  size of one tile
 * @param {{value:boolean}} o.enabled
 * @param {[number,number]} o.profile
 */
export function addParallax(sh,{relief,metres,enabled,profile:[steps,range]}){
 sh.uniforms.relief={value:relief}
 sh.uniforms.parallaxOn=enabled
 // Reads at the displaced position keep the undisplaced gradients: no seams where the ray jumps.
 const shifted=(/** @type {string} */code)=>code.replace(/texture2D\(\s*(\w+),\s*(v\w*Uv)\s*\)/g,(_,map,uv)=>`textureGrad(${map},${uv}+pomUv,dFdx(${uv}),dFdy(${uv}))`)
 for(const name of ['map_fragment','roughnessmap_fragment','aomap_fragment','normal_fragment_maps'])
  sh.fragmentShader=sh.fragmentShader.replace(`#include <${name}>`,()=>shifted(/** @type {any} */(T.ShaderChunk)[name]))
 sh.fragmentShader=sh.fragmentShader
  .replace('vec2 q=vWp.xz+vWp.y*vec2(.21,1.);','vec2 q=vWp.xz+vWp.y*vec2(.21,1.)+pomShift;')
  .replace('texture2D(map,vMapUv*1.41+.34)','texture2D(map,(vMapUv+pomUv)*1.41+.34)')
  .replace('void main() {',`
   uniform sampler2D relief;
   uniform bool parallaxOn;
   const mat2 POM_FINE=mat2(.18,.12,-.12,.18);
   vec2 pomShift=vec2(0.),pomUv=vec2(0.),pomSlope=vec2(0.),pomDx,pomDy;
   float pomDepth=0.,pomCrack=0.;
   // Depth in metres below the surface at a position of the wear pattern.
   float pitAt(vec2 w,vec2 st,float cracked){
    float stones=clamp(.86-textureGrad(relief,st,pomDx/${metres.toFixed(2)},pomDy/${metres.toFixed(2)}).r,0.,1.)*.013;
    // Twice the footprint: softer walls than the painted line.
    float coarse=textureGrad(wearField,w*.107+vec2(.17,.26),pomDx*.214,pomDy*.214).r;
    float fine=textureGrad(wearField,POM_FINE*w,POM_FINE*pomDx*2.,POM_FINE*pomDy*2.).r;
    pomCrack=smoothstep(.2,.85,max(coarse,fine*.68)*cracked);
    return stones+.011*pomCrack;
   }
   void parallax(){
    vec3 toEye=cameraPosition-vWp;
    float away=length(toEye),fade=1.-smoothstep(${(range*.45).toFixed(2)},${range.toFixed(2)},away);
    pomDx=dFdx(vWp.xz);pomDy=dFdy(vWp.xz);
    float level=inverseTransformDirection(normalize(vNormal),viewMatrix).y;
    if(!parallaxOn||fade<=0.||level<.95)return;
    toEye/=away;
    vec2 base=vWp.xz+vWp.y*vec2(.21,1.),st=vMapUv,slope=-toEye.xz/max(toEye.y,.16);
    float cracked=smoothstep(.19,.52,sn(base*.35)*.55+sn(base*1.7)*.3+sn(base*6.)*.15);
    float layer=.022/${steps.toFixed(1)},ray=0.,last=0.,before=0.,pit=0.;
    for(int i=0;i<=${steps};i++){
     vec2 at=slope*ray;
     pit=pitAt(base+at,st+at/${metres.toFixed(2)},cracked)*fade;
     if(ray>=pit)break;
     before=pit-ray;last=ray;ray+=layer;
    }
    // Between the last two steps the ground is taken as a straight line.
    float over=max(0.,ray-pit);
    pomDepth=mix(last,ray,before/max(before+over,.00001));
    pomShift=slope*pomDepth;
    pomUv=pomShift/${metres.toFixed(2)};
    // Slope of the crack walls and stones for the lighting.
    const float e=.004;
    vec2 at=base+pomShift,uv=st+pomUv;
    float here=pitAt(at,uv,cracked);
    float crackHere=pomCrack;
    pomSlope=fade*vec2(pitAt(at+vec2(e,0.),uv+vec2(e,0.)/${metres.toFixed(2)},cracked)-here,
                       pitAt(at+vec2(0.,e),uv+vec2(0.,e)/${metres.toFixed(2)},cracked)-here)/e;
    pomCrack=crackHere*fade;
   }
   void main() {
    parallax();
  `)
 // The walls of a crack catch or lose the light; its floor lies out of the low sun.
 const normals=shifted(T.ShaderChunk.normal_fragment_maps)
 sh.fragmentShader=sh.fragmentShader.replace(normals,()=>normals+`
  normal=normalize(normal+mat3(viewMatrix)*vec3(pomSlope.x,0.,pomSlope.y)*mix(.5,.22,pomCrack));
 `).replace('#include <opaque_fragment>',`
  float sunken=smoothstep(.004,.016,pomDepth)*pomCrack;
  outgoingLight-=(reflectedLight.directDiffuse+reflectedLight.directSpecular)*.85*sunken
   +(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular)*.5*sunken;
  #include <opaque_fragment>
 `)
}
