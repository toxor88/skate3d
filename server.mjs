import {fileURLToPath} from 'node:url'
import http from 'node:http'
import fs from 'node:fs'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const port=Number(process.argv[2]||5174)
http.createServer((req,res)=>{
 const path=req.url.split('?')[0].slice(1)||'game.html'
 if(path==='webgpu.html'||path==='webgl.html'){
  const gpu=path==='webgpu.html'
  let html=fs.readFileSync('game.html','utf8')
  if(gpu)html=html.replace('"three":"./node_modules/three/build/three.module.js"','"three":"./node_modules/three/build/three.webgpu.js","three/webgpu":"./node_modules/three/build/three.webgpu.js","three/tsl":"./node_modules/three/build/three.tsl.js"')
  res.setHeader('Content-Type','text/html; charset=utf-8')
  return res.end(html.replace('MACBA / Barcelona','MACBA / '+(gpu?'WebGPU':'WebGL 2')).replace('src="game.js"','src="comparison.js"'))
 }
 if(!/^(dallas\.(html|js)|dallas\/[a-z-]+\.js|renders\/dallas-review\/(index\.html|(before|after)-[0-7]\.jpg)|assets\/models\/([a-z-]+\.glb|LICENSES\.txt)|dallas-rider\.js|skate-stride\.js|assets\/dallas_anatomy\.json|topsoul\.js|grinds\.js|comparison\.js|gpu-materials\.js|assets\/[a-zA-Z0-9_]+\.(jpg|hdr)|materials\.js|game\.html|game\.js|index\.html|scene\.js|Aeon60_LICENSE_ATTRIBUTION\.txt|SM_Aeon60_(Body_[LR]|Wheel)\.fbx|node_modules\/three\/[\w./-]+\.js)$/.test(path)||path.includes('..')||!fs.existsSync(path))return res.writeHead(404).end()
 res.setHeader('Content-Type',({'json':'application/json','hdr':'application/octet-stream','jpg':'image/jpeg','html':'text/html','js':'text/javascript','txt':'text/plain'})[path.split('.').pop()]||'application/octet-stream')
 fs.createReadStream(path).pipe(res)
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))





