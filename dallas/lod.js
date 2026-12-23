// @ts-check
import * as T from 'three'

/**
 * A model of a pack: for every LOD (0 = nearest) the geometry of each material.
 * @typedef {{name:string,lods:Map<string,T.BufferGeometry>[]}} Model
 */

/**
 * The level to show at a distance. `limits` are the far ends of each level in metres; past the
 * last one the object is hidden (levels.length). A level only changes once the camera is 6 %
 * beyond its limit, so standing on a boundary cannot flicker.
 * @param {number} distance @param {number[]} limits @param {number} current  -1 = not set yet
 */
export function pickLevel(distance,limits,current){
 let level=limits.findIndex(d=>distance<d)
 if(level<0)level=limits.length
 if(current<0||level===current)return level
 const edge=limits[level>current?level-1:level]
 return level>current?(distance>edge*1.06?level:level-1):(distance<edge*.94?level:level+1)
}

/**
 * Static objects with distance-based detail. Everything that shares a material is one
 * BatchedMesh (one multi-draw call), culled per object for the camera and the sun's shadow map.
 * Usage: place() every object, build() once, update(camera positions) every frame.
 */
export function createLod(/** @type {{scene:T.Scene,bias?:number}} */{scene,bias=1}){
 /** @type {{model:Model,matrix:T.Matrix4,color:T.Color|null,limits:number[],centre:T.Vector3,level:number,parts:{mesh:T.BatchedMesh,id:number,shapes:number[]}[]}[]} */
 const objects=[]
 /** @type {T.BatchedMesh[]} */
 const meshes=[]
 /** @param {Model} model @param {T.Matrix4} matrix @param {{limits:number[],color?:T.Color|null}} options */
 function place(model,matrix,{limits,color=null}){
  const centre=new T.Vector3().setFromMatrixPosition(matrix)
  objects.push({model,matrix:matrix.clone(),color,limits:limits.map(d=>d*bias),centre,level:-1,parts:[]})
 }
 /** @param {Record<string,T.Material>} materials @param {{noShadow?:string[]}} [options] */
 function build(materials,{noShadow=[]}={}){
  for(const [name,material] of Object.entries(materials)){
   const users=objects.filter(o=>o.model.lods.some(l=>l.has(name)))
   if(!users.length)continue
   const models=[...new Set(users.map(o=>o.model))]
   const all=models.flatMap(m=>m.lods.flatMap(l=>l.get(name)??[]))
   const total=(/** @type {(g:T.BufferGeometry)=>number} */f)=>all.reduce((s,g)=>s+f(g),0)
   const mesh=new T.BatchedMesh(users.length,total(g=>g.attributes.position.count),total(g=>/** @type {T.BufferAttribute} */(g.index).count),material)
   mesh.name='lod-'+name
   // Order matters for blended surfaces, and for foliage: near crowns first hide the ones behind.
   mesh.sortObjects=material.transparent||material.alphaTest>0
   const ids=new Map(all.map(g=>[g,mesh.addGeometry(g)]))
   for(const o of users){
    // A level without this material keeps the nearest one that has it out of sight.
    const shapes=o.model.lods.map(l=>{const g=l.get(name);return g?/** @type {number} */(ids.get(g)):-1})
    const id=mesh.addInstance(/** @type {number} */(shapes.find(s=>s>=0)))
    mesh.setMatrixAt(id,o.matrix)
    if(users.some(u=>u.color))mesh.setColorAt(id,o.color??new T.Color(1,1,1))
    o.parts.push({mesh,id,shapes})
   }
   mesh.computeBoundingSphere()
   mesh.castShadow=!noShadow.includes(name);mesh.receiveShadow=true
   for(const g of all)g.dispose()
   scene.add(mesh);meshes.push(mesh)
  }
 }
 /**
  * @param {...T.Vector3} eyes  one position per view; the nearest one decides
  * @returns {boolean} whether anything that casts a shadow changed
  */
 function update(...eyes){
  let recast=false
  for(const o of objects){
   const level=pickLevel(Math.min(...eyes.map(e=>e.distanceTo(o.centre))),o.limits,o.level)
   if(level===o.level)continue
   o.level=level
   for(const {mesh,id,shapes} of o.parts){
    recast||=mesh.castShadow
    const shape=level<shapes.length?shapes[level]:-1
    mesh.setVisibleAt(id,shape>=0)
    if(shape>=0)mesh.setGeometryIdAt(id,shape)
   }
  }
  return recast
 }
 return {place,build,update,objects,meshes}
}
