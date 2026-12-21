// Comparison-only entry. Both modes run the same game and fixed 120 Hz inputs.
const gpuPage=location.pathname.endsWith('/webgpu.html')
const other=gpuPage?'webgl':'webgpu'
const panel=document.createElement('section')
panel.id='bench'
panel.innerHTML=`
 <div><strong>Indítás…</strong><output>– FPS</output></div>
 <div class="detail">Grafika betöltése</div>
 <div class="scores" hidden></div>
 <div class="actions"><button type="button" disabled>B · Tesztmenet</button><a href="${other}.html">${gpuPage?'WebGL 2':'WebGPU'} ↗</a></div>
`
const style=document.createElement('style')
style.textContent=`
#bench{position:fixed;top:5vh;right:4vw;width:214px;padding:13px 15px;border-radius:8px;
 background:#12202bdb;backdrop-filter:blur(8px);border:1px solid #ffffff24;color:#fff;z-index:2;
 font:600 12px Arial;font-variant-numeric:tabular-nums}
#bench div:not([hidden]){display:flex;align-items:center;justify-content:space-between;gap:8px}
#bench strong{font:italic 900 17px Arial;letter-spacing:-.4px}
#bench output{color:#ff915d;font:700 15px monospace;white-space:nowrap}
#bench .detail{font-size:11px;color:#d1dee4;margin:6px 0 11px;line-height:1.4}
#bench .scores:not([hidden]){display:block;margin:10px 0;line-height:1.65;font-size:11px;border-top:1px solid #ffffff27;padding-top:7px;white-space:pre-line}
#bench a,#bench button{flex:1;position:static;background:#ffffff14;border:1px solid #ffffff40;color:white;
 text-decoration:none;font:600 11px Arial;text-align:center;border-radius:5px;padding:7px 0;cursor:pointer}
#bench button{color:#1b2228;background:#ff8954;border-color:#ff8954}
#bench .lighting:not([hidden]){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin-bottom:8px}
#bench .scores:not([hidden]){max-height:116px;overflow:auto;scrollbar-width:thin}
#bench .scores div:not([hidden]){display:block;white-space:pre-line;line-height:1.35;margin-bottom:6px}
#bench .scores div:last-child{margin-bottom:0}
#bench .scores div::first-line{font-weight:800}
#bench .scores div.active{color:#ffaf84}
@media(max-width:670px){#bench .lighting button{font-size:10px;gap:3px}}
#bench .lighting button{display:flex;align-items:center;justify-content:center;gap:6px;color:#c5cfd7;background:#0b141a55;border-color:#ffffff30}
#bench .lighting button[aria-pressed=true]{color:white;background:#d861222e;border-color:#ff925d9c}
#bench .lighting button::before{content:'';width:6px;height:6px;background:#a5acb4;border-radius:50%}
#bench .lighting button[aria-pressed=true]::before{background:#ff8954}
#bench button:disabled{opacity:.55;cursor:default}
#bench button:hover,#bench a:hover{filter:brightness(1.15);border-color:#fff}
body.clean #bench{display:none}
body:has(#bench) main[style]{top:calc(5vh + var(--bench-height,160px) + 10px)!important;pointer-events:none}
@media(max-width:670px){body:has(#bench) main[style]{top:32vh!important}}
@media(max-width:670px){#bench{top:auto;bottom:15vh;right:3vw;padding:9px;width:185px}}
`
document.head.append(style)
document.body.append(panel)
new ResizeObserver(()=>document.body.style.setProperty('--bench-height',panel.offsetHeight+'px')).observe(panel)
const $=s=>panel.querySelector(s)
const status=$('.detail'),button=$('button'),scores=$('.scores')
const params=new URLSearchParams(location.search)
const startLane=/^[1-8]$/.test(params.get('spot'))?Number(params.get('spot')):1
let ready=false,firstFrame=true
function failed(message){
 $('strong').textContent='Indítási hiba'
 status.textContent=message
 button.disabled=true
}
window.addEventListener('error',()=>failed('Grafikai hiba. Próbáld a másik módot.'))
window.macbaCompare=(renderer,gpu)=>{
 const native=gpu&&renderer.backend.isWebGPUBackend===true
 const fallback=gpu&&!native
 const mode=fallback?'WebGL 2 · tartalék':native?'WebGPU':'WebGL 2'
 $('strong').textContent=mode
 document.title='MACBA / '+mode
 const canvas=renderer.domElement
 let playing=false,requested=false,tick=-1,frames=[],start,prev
 let resolution='',liveStart=0,count=0,previousLane=-1
 const options=[
  [1,'G','SSGI','Visszavert szórt fény'],
  [2,'F','SSR','Képernyőtérben számolt tükröződés'],
  [4,'T','TAA','Időbeli élsimítás'],
  [8,'M','Motion blur','Mozgáselmosás'],
  [16,'O','GTAO','Árnyékolás a közeli felületek takarása alapján']
 ]
 const labels=Array.from({length:1<<options.length},(_,bits)=>options.filter(([bit])=>bits&bit)
  .map(([,key,name])=>key==='M'?'Blur':name).join(' + ')||'WebGPU alap')
 let effects,mask=labels.length-1,restore=mask
 const scoreLabel=()=>native?labels[mask]:mode
 function connect(settings){
  effects=settings
  const bar=document.createElement('div')
  bar.className='lighting'
  for(const [bit,key,name,title] of [...options,[0,'X','Alapkép','Effektek kikapcsolása vagy visszaállítása']]){
   const control=document.createElement('button')
   control.type='button'
   control.title=title
   control.textContent=key+' · '+name
   control.dataset.bit=bit
   control.onclick=()=>{control.blur();change(bit)}
   bar.append(control)
  }
  $('.actions').before(bar)
  updateControls()
 }
 function updateControls(){
  if(!effects)return
  effects.mask=mask
  effects.set(mask&1,(mask>>1)&1)
  panel.querySelectorAll('.lighting button').forEach(b=>{
   const bit=Number(b.dataset.bit)
   b.setAttribute('aria-pressed',String(bit?!!(mask&bit):mask===0))
   b.disabled=playing||requested||!ready
  })
 }
 function change(bit){
  if(!effects||!ready||playing||requested)return
  if(mask)restore=mask
  mask=bit?mask^bit:mask?0:restore
  updateControls()
  showScores()
 }
 const runs=['Korlát · Royale','Padka · Makio']
 const runTicks=636,total=runTicks*runs.length
 const resolutionNow=()=>canvas.width+' × '+canvas.height
 function read(mode){
  try{return sessionStorage.getItem('macba-motion-v1-'+resolution+'-'+mode)}catch{return null}
 }
 function showScores(){
  const rows=[]
  for(const label of ['WebGL 2',...labels]){
   const value=read(label)
   if(!value)continue
   const row=document.createElement('div')
   row.textContent=label+'\n'+value
   if(label===scoreLabel()){row.className='active';rows.unshift(row)}
   else rows.push(row)
  }
  scores.hidden=!rows.length
  scores.replaceChildren(...rows)
  scores.scrollTop=0
  scores.title='Átlagos képkockaszám és a képkockaidő 95. percentilise. Az alacsonyabb idő jobb.'
 }
 function idle(){
  status.textContent=resolution+(fallback?' · WebGPU nem elérhető':' · 10,6 mp-es mérés')
  updateControls()
  button.disabled=fallback
  button.textContent='B · Tesztmenet'
  showScores()
 }
 function toggle(){
  if(!ready||fallback)return
  if(playing||requested){cancel();return}
  document.body.classList.remove('clean')
  requested=true
 }
 function cancel(){
  requested=playing=false
  tick=-1
  idle()
  status.textContent='Mérés megszakítva'
  dispatchEvent(new KeyboardEvent('keydown',{code:'Digit'+(previousLane+1)}))
 }
 button.onclick=()=>{button.blur();toggle()}
 addEventListener('keydown',e=>{
  if(e.code==='KeyB'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)toggle()
  if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   for(const [bit,key] of options)if(e.code==='Key'+key)change(bit)
   if(e.code==='KeyX')change(0)
  }
  if(e.code==='Escape'&&(playing||requested))cancel()
 })
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&(playing||requested))cancel()})

 return {
  connect,
  get playing(){return playing},
  advance(now,step,down,up,lane){
   const key=code=>({code,preventDefault(){}})
   const size=resolutionNow()
   if(resolution!==size){
    resolution=size
    if(playing)cancel()
    if(ready)idle()
   }
   if(firstFrame){
    firstFrame=false
    down(key('Digit'+startLane))
    status.textContent='Árnyékok és tükröződések…'
    return true
   }
   if(!ready){
    ready=true
    liveStart=now
    idle()
   }
   if(previousLane!==lane()&&!playing){
    previousLane=lane()
    $('a').href=other+'.html?spot='+(previousLane+1)
   }
   count++
   if(count===2&&now-liveStart>650){liveStart=now;count=1}
   if(count>=4&&now-liveStart>=650){
    $('output').textContent=Math.round(1000*(count-1)/(now-liveStart))+' FPS'
    liveStart=now
    count=1
   }
   if(requested){
    requested=false
    playing=true
    updateControls()
    start=now+1400
    frames=[]
    tick=-1
    button.textContent='B · Megállítás'
    scores.hidden=true
    status.textContent='Bemelegítés…'
    down(key('Digit1'))
   }
   if(!playing)return false
   if(now<start)return true
   if(tick===-1){
    prev=start=now
    tick=0
   }else{
    frames.push(now-prev)
    prev=now
   }
   const end=Math.min(total,Math.floor((now-start)*.12))
   while(tick<end){
    const t=tick%runTicks
    const lap=Math.floor(tick/runTicks)
    const arrow=lap===0?'ArrowDown':'ArrowRight'
    if(t===0){
     status.textContent=(lap+1)+' / 2　'+runs[lap]
     down(key('Digit'+(lap+1)))
     down(key('KeyW'))
    }
    if(t===210)down(key('Space'))
    if(t===282){up(key('Space'));down(key(arrow));up(key(arrow))}
    step(1/120)
    tick++
   }
   if(end===total){
    playing=false
    const avg=(1000*frames.length/(now-start)).toFixed(1)
    const slow=frames.sort((a,b)=>a-b)[Math.ceil(frames.length*.95)-1].toFixed(1)
    const result=avg.replace('.',',')+' FPS · P95 '+slow.replace('.',',')+' ms'
    try{sessionStorage.setItem('macba-motion-v1-'+resolution+'-'+scoreLabel(),result)}catch{}
    down(key('Digit'+(previousLane+1)))
    idle()
    if(!read(scoreLabel()))status.textContent=result
   }
   return true
  }
 }
}
if(gpuPage&&params.has('kepek'))compareCaptures()
else try{
 await import('./game.js')
}catch(err){
 failed('A betöltés nem sikerült. Próbáld a másik módot.')
 console.error(err)
}

// Static captures from the same simulation ticks. The comparison works even
// on devices without WebGPU and does not start the renderer in the background.
function compareCaptures(){
 const motion=params.get('kepek')==='mozgas'
 const gtao=params.get('kepek')==='gtao'
 const category=gtao?'GTAO':motion?'Mozgás':'Fények'
 const pages=[['Fények','?kepek'],['Mozgás','?kepek=mozgas'],['GTAO','?kepek=gtao']]
 const links=pages.filter(([label])=>label!==category).map(([label,url])=>`<a href="${url}">${label}</a>`).join(' · ')
 const tip=gtao?'Figyeld a kerekek és az élek körüli árnyékokat. Csak a GTAO beállítása változik.':
  motion?'Mindkét oldalon aktív az SSGI és az SSR. Figyeld a korlát élét és a talajt.':
  'Figyeld a rámpán tükröződő plakátot és a korik alatti fényeket.'
 document.title='MACBA / '+category+' összehasonlítása'
 document.body.replaceChildren()
 document.body.className='captures'
 const css=document.createElement('style')
 css.textContent=`
 body.captures{background:#101820;color:#f5f6f7;overflow:auto;display:grid;place-items:center;min-height:100dvh}
 .captures article{width:min(1280px,94vw,calc((100dvh - 164px)*16/9));min-width:min(94vw,640px);padding:20px 0}
 .captures nav,.captures section{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
 .captures h1{font:italic 900 25px Arial;letter-spacing:-1px;margin:0}
 .captures h1 i{color:#ff8144;font:700 11px monospace;letter-spacing:1px;margin-left:12px}
 .captures a{position:static;font:bold 13px Arial;color:#ff9968;text-decoration:none}
 .captures figure{position:relative;margin:16px 0;aspect-ratio:16/9;overflow:hidden;border-radius:8px;--x:50%;background:#29343b}
 .captures img{position:absolute;width:100%;height:100%;object-fit:cover}
 .captures img:first-child{clip-path:inset(0 calc(100% - var(--x)) 0 0);z-index:1}
 .captures figure label{position:absolute;inset:0;cursor:ew-resize;z-index:3;touch-action:none}
 .captures input{opacity:0;width:100%;height:100%;margin:0;cursor:inherit}
 .captures figure:focus-within{outline:2px solid #ff9968}
 .captures .bar{position:absolute;top:0;left:var(--x);height:100%;width:2px;background:#fff;z-index:2;box-shadow:0 0 8px #0006}
 .captures .bar:after{content:'‹ ›';white-space:pre;position:absolute;top:50%;transform:translate(-50%,-50%);background:#ff8344;color:#14202b;font:bold 21px Arial;border-radius:50%;width:38px;line-height:38px;text-align:center;border:2px solid white}
 .captures figure span{position:absolute;top:12px;left:12px;background:#101820dc;border-radius:4px;padding:7px 10px;z-index:2;font:700 12px monospace}
 .captures figure span:last-of-type{left:auto;right:12px}
 .captures button{border:1px solid #45535d;background:#1e2932;border-radius:5px;font:700 12px Arial;color:white;padding:9px 13px;cursor:pointer}
 .captures button[aria-pressed=true]{background:#ff8344;color:#101820;border-color:transparent}
 .captures button:hover{border-color:white}
 .captures p{color:#bcc8d0;font:13px/1.5 Arial;margin:14px 0 0}
 .captures p a{font:inherit;color:inherit;text-decoration:underline}
 `
 document.head.append(css)
 const root=document.createElement('article')
 root.innerHTML=`
 <nav><h1>MACBA<i>WEBGPU / ${category.toLocaleUpperCase('hu')}</i></h1><a href="webgpu.html">Játék indítása ↗</a></nav>
 <figure>
  <img alt="Alapkép" draggable="false"><img alt="Bekapcsolt effektek" draggable="false">
  <span>${gtao?'GTAO KI':'ALAP'}</span><span id="effect">${gtao?'GTAO BE':''}</span><div class="bar"></div>
  <label><input type="range" min="0" max="100" value="50" aria-label="Az alapkép szélessége"></label>
 </figure>
 <section>
  ${gtao?`
  <div>Árnyékolás · MACBA</div>
  <div><button data-spot="boots">Korik</button> <button data-spot="ledge">Padka</button> <button data-spot="stairs">Lépcső</button></div>`:motion?`
  <div>Royale · Korlát</div>
  <div><button data-fx="aa">TAA</button> <button data-fx="mb">Motion blur</button> <button data-fx="both">TAA + Motion blur</button></div>`:`
  <div><button data-spot="2">Makio</button> <button data-spot="1">Royale</button></div>
  <div><button data-fx="gi">SSGI</button> <button data-fx="ssr">SSR</button> <button data-fx="both">SSGI + SSR</button></div>`}
 </section>
 <p>Húzd a választóvonalat a két játékkép összevetéséhez. ${tip} · ${links} · <a href="Aeon60_LICENSE_ATTRIBUTION.txt">Arnaud Chansavang · CC BY-NC-SA 4.0</a></p>`
 document.body.append(root)
 let spot=gtao?'boots':'2',effect=gtao?'on':'both'
 const [left,right]=root.querySelectorAll('img')
 const line=root.querySelector('input')
 line.oninput=()=>root.querySelector('figure').style.setProperty('--x',line.value+'%')
 function update(){
  const path=motion?'assets/motion_':(gtao?'assets/gtao_':'assets/macba_')+spot+'_'
  left.src=path+'base.jpg'
  right.src=path+effect+'.jpg'
  for(const button of root.querySelectorAll('button')){
   const active=button.dataset.spot===spot||button.dataset.fx===effect
   button.setAttribute('aria-pressed',String(active))
   if(active&&button.dataset.fx)root.querySelector('#effect').textContent=button.textContent
  }
 }
 root.addEventListener('click',e=>{
  if(e.target.tagName!=='BUTTON')return
  spot=e.target.dataset.spot||spot
  effect=e.target.dataset.fx||effect
  update()
 })
 update()
}
