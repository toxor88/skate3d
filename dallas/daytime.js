// @ts-check
import * as T from 'three'

/** @typedef {[number,number,number]} RGB  linear light */
/**
 * Everything that depends on the time of day. `sun` is the light that casts shadows: the moon in the evening.
 * @typedef {object} Daytime
 * @property {string} title
 * @property {string} sky  equirectangular HDR in assets/
 * @property {[number,number]} sunAt  brightest texel of the sky, 0..1 from the top left
 * @property {number} azimuth  direction of the sun: 0 = down the valley (+x), a quarter turn = +z
 * @property {number|null} slope  height of the sun per metre; null = as photographed
 * @property {number} reach  metres between the shadow camera and the middle of the park
 * @property {number} sunColor
 * @property {number} sunLight
 * @property {[number,number,number]} hemisphere  sky colour, ground colour, strength
 * @property {number} environment  strength of the sky in reflections and ambient light
 * @property {RGB} probe  tint of the two light probes, which were rendered at sunset
 * @property {number} exposure
 * @property {[RGB,RGB]} skyGain  brightness of the photographed sky at the horizon and higher up
 * @property {[RGB,RGB,RGB]} haze  away from the sun, towards it, extra glow around it
 * @property {number} fog  density
 * @property {number} disc  brightness of the sun's disc and halo
 * @property {RGB} discColor
 * @property {RGB|null} shafts  light scattered by the haze (dallas/shafts.js)
 * @property {number} clouds  how much a cloud shadow takes away
 * @property {RGB} through  sunlight shining through leaves, relative to sunset
 * @property {[number,number]|null} longShade  metres that the soft shade under a tree moves per step
 * @property {RGB} far  unlit distant things: tree belt, ridges, roofs
 * @property {RGB} ridge
 * @property {[number,number,number]} city  walls, lit windows, reflected sky
 * @property {RGB} lampGlass
 * @property {boolean} lamps  whether the lamps light the ground
 * @property {number} rooms  light from the windows of the nearby houses
 * @property {number} signs  strength of lit signs and entrances, relative to sunset
 */

/** @type {Record<string,Daytime>} */
const TIMES={
 morning:{title:'Reggel',sky:'qwantani_morning_puresky_2k',sunAt:[.600342,.388184],azimuth:Math.PI+.42,slope:null,reach:52,
  sunColor:0xffe0b8,sunLight:3.9,hemisphere:[0xc4dcff,0xb9ad92,.95],environment:.4,probe:[.8,1,1.25],exposure:1,
  skyGain:[[.42,.46,.5],[.5,.62,.8]],haze:[[.42,.50,.60],[.74,.66,.54],[.30,.23,.13]],fog:.0032,
  disc:1,discColor:[1,.84,.6],shafts:[.095,.074,.05],clouds:.4,through:[.85,1,1.05],longShade:[1.42,.63],
  far:[1.1,1.15,1.1],ridge:[1.25,1.6,1.05],city:[1.35,.55,1.8],lampGlass:[.62,.63,.6],lamps:false,rooms:0,signs:.6},
 noon:{title:'Dél',sky:'kloofendal_48d_partly_cloudy_puresky_hdri',sunAt:[.594971,.233887],azimuth:-1.2,slope:null,reach:40,
  sunColor:0xfff3e2,sunLight:4.6,hemisphere:[0xc9e0ff,0xb5ab93,1.05],environment:.42,probe:[1,1.3,1.75],exposure:1.12,
  skyGain:[[.5,.56,.62],[.42,.5,.66]],haze:[[.50,.60,.73],[.58,.66,.76],[0,0,0]],fog:.0019,
  disc:1,discColor:[1,.95,.86],shafts:[.03,.03,.029],clouds:.5,through:[.7,.95,1.1],longShade:null,
  far:[1.35,1.4,1.2],ridge:[1.45,1.9,1.1],city:[1.7,.45,1.5],lampGlass:[.8,.8,.76],lamps:false,rooms:0,signs:.4},
 // Brightest texel of Qwantani Sunset. This is the look everything else was tuned for.
 sunset:{title:'Naplemente',sky:'qwantani_sunset_puresky_hdri_2k',sunAt:[1228.5/2048,477.5/1024],azimuth:.065,slope:.216,reach:40,
  sunColor:0xffc798,sunLight:3.8,hemisphere:[0xc2dcff,0xd4ae90,.81],environment:.18,probe:[1,1,1],exposure:1.04,
  skyGain:[[.24,.205,.186],[.118,.15,.19]],haze:[[.38,.435,.50],[.69,.425,.277],[.36,.19,.065]],fog:.0027,
  disc:1,discColor:[1,.72,.38],shafts:[.11,.0682,.0352],clouds:.5,through:[1,1,1],longShade:[-1.55,-.1],
  far:[1,1,1],ridge:[1,1,1],city:[1,1,1],lampGlass:[2.6,1.9,1.15],lamps:false,rooms:0,signs:1},
 evening:{title:'Este',sky:'qwantani_moonrise_puresky_2k',sunAt:[.600342,.42334],azimuth:.3,slope:null,reach:40,
  sunColor:0xa9c2ff,sunLight:.9,hemisphere:[0x7f9cd8,0x4a4a55,.55],environment:.06,probe:[.035,.045,.07],exposure:1.2,
  skyGain:[[.05,.052,.06],[.075,.08,.1]],haze:[[.026,.03,.044],[.05,.056,.074],[.03,.034,.044]],fog:.0027,
  disc:.05,discColor:[.8,.88,1],shafts:null,clouds:.35,through:[.035,.06,.14],longShade:[-1.48,-.46],
  far:[.06,.075,.1],ridge:[.09,.13,.13],city:[.06,1.7,.2],lampGlass:[8,5.6,3],lamps:true,rooms:1.5,signs:1.2}
}

/**
 * The chosen time (?time=, default sunset) and its menu. Changing it reloads the level, like the quality menu.
 * @param {URLSearchParams} params
 */
export function createDaytime(params){
 const asked=params.get('time')??'',name=Object.hasOwn(TIMES,asked)?asked:'sunset',day=TIMES[name]
 const menu=/** @type {HTMLSelectElement|null} */(document.querySelector('#daytime'))
 if(menu){
  for(const [key,{title}] of Object.entries(TIMES))menu.add(new Option(title,key))
  menu.value=name
  menu.onchange=()=>{
   const url=new URL(location.href)
   url.searchParams.set('time',menu.value)
   location.assign(url)
  }
 }
 // Where the sun stands in the photograph, and the rotation that brings it to its place in the level.
 const lon=2*Math.PI*(day.sunAt[0]-.5),lat=Math.PI*(.5-day.sunAt[1])
 const captured=new T.Vector3(Math.cos(lon)*Math.cos(lat),Math.sin(lat),Math.sin(lon)*Math.cos(lat))
 const sunDir=new T.Vector3(Math.cos(day.azimuth),day.slope??Math.tan(lat),Math.sin(day.azimuth)).normalize()
 // Only turn the sky around the vertical where the height matches: the horizon stays level.
 const skyRotation=day.slope===null?new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),lon-day.azimuth)
  :new T.Quaternion().setFromUnitVectors(captured,sunDir)
 return {...day,name,sunDir,skyRotation,colour:(/** @type {RGB} */c)=>new T.Color(...c)}
}

/** A colour as a GLSL constant. @param {number[]} c */
export const glsl=c=>'vec3('+c.map(v=>v.toFixed(5)).join(',')+')'
