// @ts-check
import * as T from 'three'

/** Cells of the lookup grid, metres per cell and its corner (x, z). */
const CELLS=64,CELL=2,CORNER=/** @type {const} */([-60,-64]),MOST=32

/** @typedef {{x:number,y:number,z:number,power:number,range:number,down:number}} Lamp  down: 1 shines downwards only, 0 all around */

/**
 * Light from the street and park lamps for every lit material. A grid over the park names the
 * strongest lamps of each cell, at most four, so a pixel never looks at more. No shadows.
 * Create it before the first material compiles, call place() once the lamps stand.
 * @param {T.DirectionalLight} sun  its shadow coordinates give the world position in the shader
 * @param {number[]} color
 */
export function createLamps(sun,color){
 const spots=new Float32Array(MOST*4),kinds=new Float32Array(MOST*2),fromBeam=new Float32Array(16)
 const cells=new Uint8Array(CELLS*CELLS*4).fill(255)
 const grid=new T.DataTexture(cells,CELLS,CELLS)
 grid.needsUpdate=true
 // Three keeps typed arrays by reference when it clones uniforms, and textures share their data.
 for(const name of ['standard','physical','lambert','phong','toon'])
  Object.assign(/** @type {any} */(T.ShaderLib)[name].uniforms,{lampSpots:{value:spots},lampKinds:{value:kinds},lampGrid:{value:grid},fromBeam:{value:fromBeam}})
 const chunks=/** @type {Record<string,string>} */(T.ShaderChunk),info='getDirectionalLightInfo( directionalLight, directLight );'
 if(!chunks.lights_fragment_begin.includes(info))throw Error('Three.js directional lighting changed')
 chunks.lights_pars_begin+=`
  uniform vec4 lampSpots[${MOST}];
  uniform vec2 lampKinds[${MOST}];
  uniform sampler2D lampGrid;
  uniform mat4 fromBeam;`
 chunks.lights_fragment_begin=chunks.lights_fragment_begin.replace(info,`
  #if UNROLLED_LOOP_INDEX == 0 && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  {
   vec3 here=(fromBeam*vDirectionalShadowCoord[0]).xyz;
   vec2 cell=(here.xz-vec2(${CORNER.map(v=>v.toFixed(1)).join(',')}))/${CELL.toFixed(1)};
   if(all(greaterThanEqual(cell,vec2(0.)))&&all(lessThan(cell,vec2(${CELLS}.)))){
    vec4 ids=texelFetch(lampGrid,ivec2(cell),0)*255.;
    // Strongest first. Foliage is too busy to show what the weaker ones add.
    #ifdef LEAF_SHADOW
    for(int k=0;k<2;k++){
    #else
    for(int k=0;k<4;k++){
    #endif
     int id=int(ids[k]+.5);
     if(id>=${MOST})break;
     vec4 spot=lampSpots[id];
     vec2 kind=lampKinds[id];
     vec3 path=spot.xyz-here;
     float d2=dot(path,path),fade=max(0.,1.-d2*d2/pow(kind.x,4.));
     vec3 dir=path*inversesqrt(d2),toLamp=mat3(viewMatrix)*dir;
     if(fade<=0.||dot(toLamp,geometryNormal)<=0.)continue;
     float cone=mix(1.,smoothstep(-.05,.62,dir.y),kind.y);
     IncidentLight lamp;
     lamp.color=vec3(${color.map(v=>v.toFixed(3)).join(',')})*spot.w*cone*fade*fade/max(d2,.09);
     lamp.direction=toLamp;
     lamp.visible=true;
     RE_Direct(lamp,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
    }
   }
  }
  #endif
  ${info}`)
 let home=0
 return {
  /** Moves the grid out of the park and back, for the profile. @param {boolean} on */
  light(on){fromBeam[12]=on?home:1e6},
  /** @param {Lamp[]} lamps */
  place(lamps){
   if(lamps.length>MOST)throw Error('Too many lamps')
   lamps.forEach((l,i)=>{spots.set([l.x,l.y,l.z,l.power],i*4);kinds.set([l.range,l.down],i*2)})
   for(let j=0;j<CELLS;j++)for(let i=0;i<CELLS;i++){
    const x=CORNER[0]+(i+.5)*CELL,z=CORNER[1]+(j+.5)*CELL
    // Light about five metres below the lamp; what adds next to nothing to the cell is left out.
    const near=lamps.map((l,id)=>{
     const d2=(l.x-x)**2+(l.z-z)**2+25
     return {id,light:l.power*Math.max(0,1-d2*d2/(l.range+CELL)**4)**2/d2}
    }).sort((a,b)=>b.light-a.light)
    const least=.02*(near.reduce((sum,l)=>sum+l.light,0)+.35)
    near.splice(4);while(near.length&&near[near.length-1].light<least)near.pop()
    near.forEach((l,k)=>{cells[(j*CELLS+i)*4+k]=l.id})
   }
   grid.needsUpdate=true
   sun.updateMatrixWorld();sun.target.updateMatrixWorld()
   sun.shadow.camera.updateProjectionMatrix()
   sun.shadow.updateMatrices(sun)
   sun.shadow.matrix.clone().invert().toArray(fromBeam)
   home=fromBeam[12]
  }
 }
}
