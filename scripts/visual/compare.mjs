import {spawn,spawnSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {diffPng} from './pngdiff.mjs'

// Visual regression for refactors of the Dallas scene. Screenshots are deterministic
// (?t= freezes the clock and seeds the random streams), so a pure refactor differs by
// at most 1/255 per channel.
//   node scripts/visual/compare.mjs save    -> render the views into renders/visual/base
//   node scripts/visual/compare.mjs check   -> render into renders/visual/new and compare with base
// Starts its own dev server on port 5195. Takes about 2 minutes. Windows + Edge only.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
const mode=process.argv[2]
if(!['save','check'].includes(mode)){console.error('usage: node scripts/visual/compare.mjs save|check');process.exit(2)}
const base=path.join(root,'renders/visual/base'),fresh=path.join(root,'renders/visual/new')
const dir=mode==='save'?base:fresh
const port=5195
// view name -> query. The overview uses the default post-processing; the follow views skip
// TAA and SSGI, which are too slow to converge in software rendering.
const views={
  a:'t=3&clean&cam=4',
  b:'t=3&clean&cam=1&taa=0&gi=0',
  c:'t=3&clean&cam=2&taa=0&gi=0'
}
const server=spawn(process.execPath,['server.mjs',String(port)],{cwd:root,stdio:'ignore'})
const stop=()=>{try{server.kill()}catch{}}
process.on('exit',stop)
await new Promise(r=>setTimeout(r,2000))
let failed=false
for(const [name,query] of Object.entries(views)){
  const out=path.join(dir,name+'.png')
  fs.rmSync(out,{force:true})
  const r=spawnSync(process.execPath,[path.join(root,'scripts/visual/shot.mjs'),`http://127.0.0.1:${port}/dallas.html?${query}`,out,'6000'],{cwd:root,stdio:'inherit'})
  if(r.status!==0||!fs.existsSync(out)){console.log(name+': FAILED to render');failed=true}
}
stop()
if(mode==='check'&&!failed){
  for(const name of Object.keys(views)){
    const r=diffPng(path.join(base,name+'.png'),path.join(fresh,name+'.png'))
    const ok=r.max<=2&&r.over2===0
    console.log(`${name}: max=${r.max} mean=${r.mean.toFixed(4)} >2:${r.over2} >16:${r.over16} ${ok?'OK':'DIFFERENT'}`)
    if(!ok)failed=true
  }
}
console.log(failed?'FAILED':mode==='save'?'baseline saved in '+base:'all views match')
process.exit(failed?1:0)
