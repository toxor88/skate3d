import {spawn,execSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

// One headless-Edge screenshot of a page (SwiftShader, no GPU needed). Windows only.
//   node scripts/visual/shot.mjs <url> <out.png> [settleMs=6000]
// Waits for the "betöltés" (loading) message to go away, then settles for a few frames.
// Run ONE at a time: several SwiftShader instances in parallel froze the machine.
const [,, url, out, settle='6000']=process.argv
if(!url||!out){console.error('usage: node scripts/visual/shot.mjs <url> <out.png> [settleMs]');process.exit(2)}
const edge=process.env.EDGE||['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p=>fs.existsSync(p))
if(!edge){console.error('msedge.exe not found; set EDGE to its path');process.exit(2)}
const killScript=path.join(path.dirname(fileURLToPath(import.meta.url)),'kill-edge.ps1')
const killEdge=()=>{try{execSync(`powershell -NoProfile -File "${killScript}"`,{stdio:'ignore'})}catch{}}
const port=Number(process.env.CDP_PORT||9333)
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'edge-cdp-'))
const proc=spawn(edge,['--headless=new','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist',
  '--remote-debugging-port='+port,'--user-data-dir='+dir,'--window-size=1280,720','--hide-scrollbars','about:blank'],{stdio:'ignore'})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
setTimeout(()=>{console.log('TIMEOUT');killEdge();process.exit(2)},170000)
const errors=[]
let ws,id=0
const pending=new Map()
const send=(method,params={})=>new Promise(res=>{const i=++id;pending.set(i,res);ws.send(JSON.stringify({id:i,method,params}))})
try{
  let list
  for(let i=0;i<60;i++){try{list=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();if(list.length)break}catch{}await sleep(500)}
  ws=new WebSocket(list.find(t=>t.type==='page').webSocketDebuggerUrl)
  await new Promise(r=>ws.onopen=r)
  ws.onmessage=e=>{
    const m=JSON.parse(e.data)
    if(m.id&&pending.has(m.id)){pending.get(m.id)(m.result);pending.delete(m.id)}
    else if(m.method==='Runtime.exceptionThrown')errors.push('EXC '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text).split('\n').slice(0,3).join(' | '))
    else if(m.method==='Runtime.consoleAPICalled'&&['error','assert'].includes(m.params.type))errors.push('console.'+m.params.type+' '+m.params.args.map(a=>a.value??a.description).join(' ').slice(0,300))
    else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error')errors.push('LOG '+m.params.entry.text)
  }
  await send('Runtime.enable');await send('Log.enable');await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false})
  await send('Page.navigate',{url})
  await sleep(3000)
  for(let i=0;i<150;i++){
    const v=(await send('Runtime.evaluate',{expression:"(document.querySelector('main')||{}).textContent||''",returnByValue:true})).result?.value
    if(!/betöltés/.test(v||''))break
    await sleep(1000)
  }
  await sleep(Number(settle))
  const r=await send('Page.captureScreenshot',{format:'png'})
  fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true})
  fs.writeFileSync(out,Buffer.from(r.data,'base64'))
}catch(e){errors.push('SCRIPT '+e.message)}
console.log(errors.length?'ERRORS:\n'+[...new Set(errors)].join('\n'):'no console errors')
killEdge()
await sleep(1500)
try{fs.rmSync(dir,{recursive:true,force:true})}catch{}
process.exit(errors.length?1:0)
