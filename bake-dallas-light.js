// Offline helper. Inject before makeFlock()'s declaration in dallas.js on a High test page.
// The returned map contains base64 Radiance RGBE files, not display-referred screenshots.
function bakeParkLight(T,scene,renderer,railPoint,rails,railTop,railSteel){
 const cube=new T.WebGLCubeRenderTarget(256,{type:T.HalfFloatType})
 const capture=new T.CubeCamera(.11,280,cube)
 const w=1024,h=w/2
 const output=new T.WebGLRenderTarget(w,h,{depthBuffer:false})
 const project=new T.ShaderMaterial({
  uniforms:{probe:{value:cube.texture}},
  vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
   varying vec2 st;
   uniform samplerCube probe;
   void main(){
    float a=(st.x-.5)*6.28318530718,b=(.5-st.y)*3.14159265359;
    vec3 rgb=max(vec3(0.),textureCube(probe,vec3(cos(b)*cos(a),sin(b),cos(b)*sin(a))).rgb);
    float e=clamp(ceil(log2(max(.0000001,max(rgb.r,max(rgb.g,rgb.b))))),-24.,24.);
    gl_FragColor=vec4(rgb*exp2(-e),(128.+e)/255.);
   }`
 })
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),project)
 quad.frustumCulled=false
 const hidden=[]
 scene.traverse(m=>{if(m.visible&&m.material===railSteel){hidden.push(m);m.visible=false}})
 const clear=renderer.autoClear,auto=renderer.shadowMap.autoUpdate
 renderer.autoClear=true
 renderer.shadowMap.autoUpdate=false
 renderer.shadowMap.needsUpdate=true
 const result={}
 const [x,z]=railPoint(rails[0],8)
 for(const [name,px,py,pz] of [['rail',x,railTop(8),z],['street',-39,9,-11]]){
  capture.position.set(px,py,pz)
  capture.update(renderer,scene)
  renderer.setRenderTarget(output)
  renderer.render(quad,new T.Camera())
  const pixels=new Uint8Array(w*h*4)
  renderer.readRenderTargetPixels(output,0,0,w,h,pixels)
  let raw='#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y '+h+' +X '+w+'\n'
  for(let i=0;i<pixels.length;i+=8192)raw+=String.fromCharCode(...pixels.subarray(i,i+8192))
  result[name]=btoa(raw)
  renderer.setRenderTarget(null)
 }
 for(const m of hidden)m.visible=true
 renderer.autoClear=clear
 renderer.shadowMap.autoUpdate=auto
 renderer.shadowMap.needsUpdate=true
 cube.dispose();output.dispose();quad.geometry.dispose();project.dispose()
 return result
}
