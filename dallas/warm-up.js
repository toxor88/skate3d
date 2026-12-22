// @ts-check
import * as T from 'three'

/**
 * Moves the first-use cost of the scene behind the loading message: compiles every shader
 * (in parallel where the browser can), then draws one complete frame with culling switched
 * off, which uploads all textures and geometry and compiles the shadow and post passes.
 * @param {object} o
 * @param {T.WebGLRenderer} o.renderer
 * @param {T.Scene} o.scene
 * @param {T.Camera} o.camera
 * @param {T.WebGLRenderTarget|null} o.target  where the game draws the scene; shaders differ for the canvas (null)
 * @param {()=>void} o.draw  one frame through the real pipeline
 */
export async function warmUp({renderer,scene,camera,target,draw}){
 const start=performance.now()
 renderer.setRenderTarget(target)
 // compile() reads the render target before it returns its promise.
 const ready=renderer.compileAsync(scene,camera)
 renderer.setRenderTarget(null)
 await ready
 const compiled=performance.now()
 /** @type {(()=>void)[]} */
 const restore=[]
 scene.traverse(o=>{
  if(o.frustumCulled){o.frustumCulled=false;restore.push(()=>{o.frustumCulled=true})}
  if(o instanceof T.BatchedMesh&&o.perObjectFrustumCulled){o.perObjectFrustumCulled=false;restore.push(()=>{o.perObjectFrustumCulled=true})}
 })
 try{draw()}finally{for(const undo of restore)undo()}
 // Drawing only queues work. Reading a pixel back waits until the GPU has finished it.
 const gl=renderer.getContext()
 gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
 console.log('Warm-up: shaders '+Math.round(compiled-start)+' ms, first frame '+Math.round(performance.now()-compiled)+' ms, '+renderer.info.programs?.length+' programs, '+renderer.info.memory.textures+' textures')
}
