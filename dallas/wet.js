// @ts-check
import * as T from 'three'
import {streetAngle,streetX,streetZ} from './path.js'

/** @typedef {{uniforms:Record<string,{value:any}>,vertexShader:string,fragmentShader:string}} Shader */

const NOISE=`
 varying vec3 wetAt;
 uniform bool wetMirror;
 uniform sampler2D wetMap;
 float wetNoise(vec2 p){vec2 i=floor(p),f=fract(p);return texture2D(wetMap,(i+f*f*(3.-2.*f)+.5)/64.).r;}
`

/** Random heights on a 64 x 64 grid. The shader and puddleAt() read the same table. */
const table=new Uint8Array(64*64)
{
 let seed=17437638
 for(let i=0;i<table.length;i++)table[i]=(seed=seed*16807%2147483647)/2147483647*256
}
/** @param {number} x @param {number} y */
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y),ease=(/** @type {number} */f)=>f*f*(3-2*f),u=ease(x-i),v=ease(y-j)
 const at=(/** @type {number} */a,/** @type {number} */b)=>table[(b&63)*64+(a&63)]/255
 return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v
}
/** Depth of the water at a level place, 0..1: the same formula as in the shader below. @param {number} x @param {number} z @param {number} y */
export function puddleAt(x,z,y){
 const broad=noise(x*.23+4,z*.23+4)*.55+noise(x*.71,z*.71)*.3+noise(x*2.9,z*2.9)*.15
 const across=(x-streetX)*Math.sin(streetAngle)-(z-streetZ)*Math.cos(streetAngle)
 const gutter=y>4&&across>2.75&&across<11.5?1-T.MathUtils.smoothstep(Math.min(Math.abs(across-3),Math.abs(across-11.25)),0,1.1):0
 return T.MathUtils.smoothstep(broad+.13*gutter,.585,.635)
}

/**
 * The level after rain (?wet=1): damp ground is darker and shinier, and water stands where it is
 * level, most of all along the kerbs. Puddles mark themselves in the alpha channel (-1..-2) and the
 * camera pass in materials.js adds what they mirror. Dry, no shader changes at all.
 * @param {URLSearchParams} params
 */
export function createWet(params){
 const map=new T.DataTexture(table,64,64,T.RedFormat)
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.magFilter=map.minFilter=T.LinearFilter
 map.needsUpdate=true
 const on=params.get('wet')==='1',menu=/** @type {HTMLSelectElement|null} */(document.querySelector('#ground'))
 if(menu){
  menu.value=on?'1':'0'
  menu.onchange=()=>{
   const url=new URL(location.href)
   url.searchParams.set('wet',menu.value)
   location.assign(url)
  }
 }
 /**
  * @param {any} material  a lit material without instancing
  * @param {object} o
  * @param {'ground'|'metal'|'grass'} o.kind
  * @param {{value:boolean}} o.mirror  whether the camera pass adds reflections
  */
 function soak(material,{kind,mirror}){
  if(!on)return
  const dry=material.onBeforeCompile
  material.onBeforeCompile=(/** @type {Shader} */sh,/** @type {any} */renderer)=>{
   dry.call(material,sh,renderer)
   if(kind==='grass'){
    sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_begin>','diffuseColor.rgb*=vec3(.62,.68,.6);\n#include <normal_fragment_begin>')
    return
   }
   if(kind==='metal'){
    sh.fragmentShader=sh.fragmentShader.replace('#include <metalnessmap_fragment>','roughnessFactor*=.62;diffuseColor.rgb*=.82;\n#include <metalnessmap_fragment>')
    return
   }
   sh.uniforms.wetMirror=mirror
   sh.uniforms.wetMap={value:map}
   sh.vertexShader='varying vec3 wetAt;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwetAt=(modelMatrix*vec4(transformed,1.)).xyz;')
   sh.fragmentShader=NOISE+sh.fragmentShader.replace('#include <metalnessmap_fragment>',`
    float wetUp=inverseTransformDirection(normalize(vNormal),viewMatrix).y;
    vec2 wetP=wetAt.xz;
    float wetBroad=wetNoise(wetP*.23+4.)*.55+wetNoise(wetP*.71)*.3+wetNoise(wetP*2.9)*.15;
    // The kerbs of the street hold the water back.
    float wetAcross=dot(wetP-vec2(${streetX.toFixed(4)},${streetZ.toFixed(4)}),vec2(${Math.sin(streetAngle).toFixed(5)},${(-Math.cos(streetAngle)).toFixed(5)}));
    float gutter=(1.-smoothstep(.0,1.1,min(abs(wetAcross-3.),abs(wetAcross-11.25))))*step(4.,wetAt.y)*step(2.75,wetAcross)*step(wetAcross,11.5);
    float puddle=smoothstep(.585,.635,wetBroad+.13*gutter)*smoothstep(.985,.998,wetUp);
    // Porous ground dries in patches, walls keep the least.
    float damp=mix(.5,mix(.55,1.,smoothstep(.36,.6,wetBroad)),smoothstep(.2,.8,wetUp));
    diffuseColor.rgb*=mix(1.,.46,damp)*(1.-.22*puddle);
    roughnessFactor=mix(mix(roughnessFactor,roughnessFactor*mix(.78,.5,smoothstep(.42,.6,wetBroad))+.06,damp),.05,puddle);
    #include <metalnessmap_fragment>
   `).replace('#include <clearcoat_normal_fragment_begin>',`
    // The film fills the grain; standing water is flat.
    normal=normalize(mix(normal,nonPerturbedNormal,max(.2*damp,.985*puddle)));
    #include <clearcoat_normal_fragment_begin>
   `).replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    if(wetMirror)reflectedLight.indirectSpecular*=1.-puddle;
   `).replace('#include <opaque_fragment>',`
    #include <opaque_fragment>
    if(wetMirror&&puddle>.02)gl_FragColor.a=-1.-.95*puddle;
   `)
  }
 }
 return {on,soak}
}
