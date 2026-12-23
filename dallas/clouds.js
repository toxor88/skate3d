// @ts-check
import * as T from 'three'

const {sin}=Math
/** Width and height of the sun's shadow camera in metres (dallas/lighting.js). */
export const BEAM=/** @type {const} */([48,44])

/**
 * How much sunlight a passing cloud lets through, by position across the sunbeam in metres.
 * The same formula runs in the materials (GLSL) and on the CPU for the sun's glare.
 */
const CLOUD=`
 float cloudShade(vec2 m,vec2 wind){
  if(wind.y<=0.)return 1.;
  vec2 p=m*vec2(.05,.11)+wind.x*vec2(.045,.017);
  float n=sin(p.x+1.7*sin(p.y*.7+.4))+.6*sin(p.y*1.3+p.x*1.9+2.)+.35*sin(p.x*3.7-p.y*2.3);
  return 1.-wind.y*smoothstep(.35,1.35,n);
 }`

/**
 * Soft cloud shadows drifting over everything the sun lights. The coordinate of the sun's
 * shadow map already is the position across the beam, so no material needs a new varying.
 * Call before the first material compiles.
 * @param {{value:number}} windTime
 * @param {number} strength  share of the sunlight a cloud takes away, 0 = off
 */
export function createClouds(windTime,strength){
 // Three clones uniforms per material but keeps typed arrays by reference: one array serves all.
 const wind=new Float32Array([0,strength])
 const chunks=/** @type {Record<string,string>} */(T.ShaderChunk)
 for(const name of ['standard','physical','lambert','phong','toon'])
  /** @type {any} */(T.ShaderLib)[name].uniforms.cloudWind={value:wind}
 const info='getDirectionalLightInfo( directionalLight, directLight );'
 if(!chunks.lights_fragment_begin.includes(info))throw Error('Three.js directional lighting changed')
 chunks.lights_pars_begin+='\nuniform vec2 cloudWind;'+CLOUD
 chunks.lights_fragment_begin=chunks.lights_fragment_begin.replace(info,info+`
  #if UNROLLED_LOOP_INDEX == 0 && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
   directLight.color*=cloudShade(vDirectionalShadowCoord[0].xy*vec2(${BEAM.map(v=>v.toFixed(1)).join(',')}),cloudWind);
  #endif`)
 const at=new T.Vector3()
 return {
  wind,
  /** Sunlight left at a point, 0..1. @param {T.Vector3} point @param {T.Matrix4} beam  world to shadow map */
  update(point,beam){
   wind[0]=windTime.value
   if(wind[1]<=0)return 1
   at.copy(point).applyMatrix4(beam)
   const x=at.x*BEAM[0]*.05+wind[0]*.045,y=at.y*BEAM[1]*.11+wind[0]*.017
   const n=sin(x+1.7*sin(y*.7+.4))+.6*sin(y*1.3+x*1.9+2)+.35*sin(x*3.7-y*2.3)
   return 1-wind[1]*T.MathUtils.smoothstep(n,.35,1.35)
  }
 }
}
