// @ts-check
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'

/**
 * Loads a model pack built by scripts/assets/build-models.mjs. Its node names are
 * "<model>/<lod>/<material>". Geometry is returned in metres, ready for BatchedMesh.
 * @param {string} name @param {number} anisotropy
 */
export async function loadPack(name,anisotropy){
 const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('./assets/models/'+name+'.glb')
 gltf.scene.updateMatrixWorld(true)
 /** @type {Record<string,import('./lod.js').Model>} */
 const models={}
 /** @type {Record<string,T.MeshStandardMaterial>} */
 const materials={}
 gltf.scene.traverse(node=>{
  if(!(node instanceof T.Mesh))return
  const [model,lod,material]=String(node.userData.name).split('/')
  const g=new T.BufferGeometry()
  // The file stores quantized integers with the scale in the node matrix.
  for(const [key,a] of Object.entries(node.geometry.attributes)){
   const out=new Float32Array(a.count*a.itemSize)
   for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)out[i*a.itemSize+k]=a.getComponent(i,k)
   g.setAttribute(key,new T.BufferAttribute(out,a.itemSize))
  }
  g.setIndex(node.geometry.index)
  g.applyMatrix4(node.matrixWorld)
  models[model]??={name:model,lods:[]}
  ;(models[model].lods[+lod]??=new Map()).set(material,g)
  materials[material]=node.material
  node.geometry.dispose()
 })
 for(const m of Object.values(materials))for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)t.anisotropy=anisotropy
 return {models,materials}
}
