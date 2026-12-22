// Assembles the static GitHub Pages site into ./_site
// Mirrors the file set and the generated webgpu/webgl pages of server.mjs.
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import path from 'node:path'

const root=fileURLToPath(new URL('..',import.meta.url))
process.chdir(root)
const out='_site'
fs.rmSync(out,{recursive:true,force:true})
fs.mkdirSync(out,{recursive:true})

const copy=(src,dst=src)=>{
  fs.mkdirSync(path.dirname(path.join(out,dst)),{recursive:true})
  fs.cpSync(src,path.join(out,dst),{recursive:true})
}

for(const f of [
  'index.html','game.html','game.js','scene.js','comparison.js','gpu-materials.js','materials.js',
  'dallas.html','dallas.js','dallas-rider.js','skate-stride.js','topsoul.js','grinds.js',
  'Aeon60_LICENSE_ATTRIBUTION.txt','SM_Aeon60_Body_L.fbx','SM_Aeon60_Body_R.fbx','SM_Aeon60_Wheel.fbx',
]) copy(f)

copy('dallas')
copy('assets')
copy('node_modules/three/build')
copy('node_modules/three/examples/jsm')
copy('node_modules/three/package.json')

const game=fs.readFileSync('game.html','utf8')
const page=gpu=>{
  let html=game
  if(gpu)html=html.replace('"three":"./node_modules/three/build/three.module.js"','"three":"./node_modules/three/build/three.webgpu.js","three/webgpu":"./node_modules/three/build/three.webgpu.js","three/tsl":"./node_modules/three/build/three.tsl.js"')
  return html.replace('MACBA / Barcelona','MACBA / '+(gpu?'WebGPU':'WebGL 2')).replace('src="game.js"','src="comparison.js"')
}
fs.writeFileSync(path.join(out,'webgpu.html'),page(true))
fs.writeFileSync(path.join(out,'webgl.html'),page(false))
fs.writeFileSync(path.join(out,'.nojekyll'),'')
console.log('Built',out)
