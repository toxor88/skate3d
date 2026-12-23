// Turns the millions of separate leaves of a scanned tree into textured cards: a few real
// chunks of the crown are photographed (orthographic software raster) and spread over the
// crown where the scan has its leaves.
const {hypot,floor,ceil,min,max,cos,sin,PI,sqrt}=Math
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{const l=hypot(...a)||1;return a.map(v=>v/l)}
export function random(seed){return()=>(seed=seed*16807%2147483647)/2147483647}

/** Split an indexed mesh into connected pieces: [{centre, tris:[first index of each triangle]}] */
export function pieces(p){
 const n=p.pos.length/3,f=new Int32Array(n).map((_,i)=>i),find=i=>{while(f[i]!==i)i=f[i]=f[f[i]];return i}
 for(let i=0;i<p.index.length;i+=3){f[find(p.index[i])]=find(p.index[i+1]);f[find(p.index[i+1])]=find(p.index[i+2])}
 const out=new Map()
 for(let i=0;i<p.index.length;i+=3){
  const k=find(p.index[i]);let o=out.get(k)
  if(!o)out.set(k,o={centre:[0,0,0],tris:[]})
  o.tris.push(i)
  for(let c=0;c<3;c++)o.centre[c]+=p.pos[p.index[i]*3+c]
 }
 return [...out.values()].map(o=>({tris:o.tris,centre:o.centre.map(v=>v/o.tris.length)}))
}
/**
 * Photograph the pieces within `radius` of `at`. layers: [{part, pieces, texture:{data,size}, tint}]
 * The picture's up axis points out of the crown. Returns size x size RGBA.
 */
export function photograph(layers,at,outward,radius,size){
 const S=size*3,colour=new Float32Array(S*S*3),depth=new Float32Array(S*S).fill(-1/0)
 const up=unit([outward[0],outward[1]+.35,outward[2]]),view=unit(cross(up,[.3,.1,1])),right=cross(up,view)
 const scale=S/2/(radius*1.16)
 for(const {part:p,pieces:list,texture:t,tint=[1,1,1]} of layers)for(const piece of list){
  const d=piece.centre.map((v,k)=>v-at[k]),[a,b,c]=[dot(d,right),dot(d,up),dot(d,view)]
  if(hypot(a,b*.92,c*1.5)>radius*.9)continue
  // Limbs that run out of the picture would end in a straight cut.
  if(piece.tris.some(i=>hypot(p.pos[p.index[i]*3]-at[0],p.pos[p.index[i]*3+1]-at[1],p.pos[p.index[i]*3+2]-at[2])>radius*1.1))continue
  for(const i of piece.tris){
   const v=[0,1,2].map(k=>{const j=p.index[i+k],q=[p.pos[j*3]-at[0],p.pos[j*3+1]-at[1],p.pos[j*3+2]-at[2]];return [S/2+dot(q,right)*scale,S/2-dot(q,up)*scale,dot(q,view),p.uv[j*2],p.uv[j*2+1]]})
   const [A,B,C]=v,area=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0])
   if(abs(area)<1e-9)continue
   const x0=max(0,ceil(min(A[0],B[0],C[0])-.5)),x1=min(S-1,floor(max(A[0],B[0],C[0])+.5)),y0=max(0,ceil(min(A[1],B[1],C[1])-.5)),y1=min(S-1,floor(max(A[1],B[1],C[1])+.5))
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const w1=((x-A[0])*(C[1]-A[1])-(y-A[1])*(C[0]-A[0]))/area,w2=((B[0]-A[0])*(y-A[1])-(B[1]-A[1])*(x-A[0]))/area,w0=1-w1-w2
    if(w0<0||w1<0||w2<0)continue
    const z=w0*A[2]+w1*B[2]+w2*C[2],o=y*S+x
    if(z<=depth[o])continue
    const tu=min(t.size-1,max(0,floor((w0*A[3]+w1*B[3]+w2*C[3])*t.size))),tv=min(t.size-1,max(0,floor((w0*A[4]+w1*B[4]+w2*C[4])*t.size))),q=(tv*t.size+tu)*3
    if(t.data[q]+t.data[q+1]+t.data[q+2]<66)continue // black background around the leaf photo
    depth[o]=z
    // leaves further inside the chunk receive less light
    const shade=.62+.38*min(1,max(0,(z/radius+1)/1.5))
    for(let k=0;k<3;k++)colour[o*3+k]=t.data[q+k]*shade*tint[k]
   }
  }
 }
 return shrink(colour,depth,size)
}
/** 3 x 3 supersampled colour and coverage to RGBA. */
function shrink(colour,depth,size){
 const S=size*3,out=Buffer.alloc(size*size*4)
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  let n=0;const sum=[0,0,0]
  for(let j=0;j<9;j++){const o=(y*3+floor(j/3))*S+x*3+j%3;if(depth[o]>-1/0){n++;for(let k=0;k<3;k++)sum[k]+=colour[o*3+k]}}
  const o=(y*size+x)*4
  if(n)for(let k=0;k<3;k++)out[o+k]=min(255,sum[k]/n)
  out[o+3]=n/9*255
 }
 return out
}
const abs=Math.abs
/**
 * A whole plant from the side (orthographic, base at the bottom edge, centred), size x size RGBA.
 * layers: [{part, texture, tint, leaf}]; wood without a texture gets one bark colour.
 */
export function portrait(layers,turn,size){
 const S=size*3,colour=new Float32Array(S*S*3),depth=new Float32Array(S*S).fill(-1/0),lo=[1/0,1/0,1/0],hi=[-1/0,-1/0,-1/0]
 for(const {part:{pos}} of layers)for(let i=0;i<pos.length;i++){lo[i%3]=min(lo[i%3],pos[i]);hi[i%3]=max(hi[i%3],pos[i])}
 const mid=lo.map((v,k)=>(v+hi[k])/2),half=lo.map((v,k)=>(hi[k]-v)/2),c=cos(turn),s=sin(turn)
 const scale=S*.97/max(half[1]*2,hypot(half[0]*c,half[2]*s)*2.1)
 for(const {part:p,texture:t,tint=[1,1,1],leaf} of layers){
  const n=p.pos.length/3,q=new Float32Array(n*3)
  for(let i=0;i<n;i++){
   const x=p.pos[i*3]-mid[0],z=p.pos[i*3+2]-mid[2]
   q[i*3]=S/2+(x*c+z*s)*scale;q[i*3+1]=S-(p.pos[i*3+1]-lo[1])*scale;q[i*3+2]=z*c-x*s
  }
  for(let i=0;i<p.index.length;i+=3){
   const [a,b,d]=[p.index[i],p.index[i+1],p.index[i+2]],[ax,ay,bx,by,dx,dy]=[q[a*3],q[a*3+1],q[b*3],q[b*3+1],q[d*3],q[d*3+1]]
   const area=(bx-ax)*(dy-ay)-(by-ay)*(dx-ax)
   if(abs(area)<1e-9)continue
   const x0=max(0,ceil(min(ax,bx,dx)-.5)),x1=min(S-1,floor(max(ax,bx,dx)+.5)),y0=max(0,ceil(min(ay,by,dy)-.5)),y1=min(S-1,floor(max(ay,by,dy)+.5))
   if(x0>x1||y0>y1)continue
   // Light from above, less of it deep in the crown.
   const out=[0,1,2].map(k=>(p.pos[a*3+k]-mid[k])/half[k]),shade=leaf?(.38+.62*min(1,hypot(...out)))*(.72+.28*max(-1,out[1])):.55
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const w1=((x-ax)*(dy-ay)-(y-ay)*(dx-ax))/area,w2=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/area,w0=1-w1-w2
    if(w0<0||w1<0||w2<0)continue
    const z=w0*q[a*3+2]+w1*q[b*3+2]+w2*q[d*3+2],o=y*S+x
    if(z<=depth[o])continue
    let rgb=[96,82,66]
    if(t){
     const u=j=>min(t.size-1,max(0,floor((w0*p.uv[a*2+j]+w1*p.uv[b*2+j]+w2*p.uv[d*2+j])*t.size))),k=(u(1)*t.size+u(0))*3
     rgb=[t.data[k],t.data[k+1],t.data[k+2]]
     if(rgb[0]+rgb[1]+rgb[2]<66)continue
    }
    depth[o]=z
    for(let k=0;k<3;k++)colour[o*3+k]=rgb[k]*shade*tint[k]
   }
  }
 }
 return shrink(colour,depth,size)
}
/** Centres of `count` leaf clusters, spread over the crown in proportion to the leaves. */
export function spread(list,cell,rnd){
 const cells=new Map()
 for(const {centre:c} of list){
  const key=c.map(v=>floor(v/cell)).join();let o=cells.get(key)
  if(!o)cells.set(key,o={n:0,sum:[0,0,0]})
  o.n++;for(let k=0;k<3;k++)o.sum[k]+=c[k]
 }
 return [...cells.values()].map(o=>({n:o.n,centre:o.sum.map(v=>v/o.n)})).sort(()=>rnd()-.5)
}
/**
 * Leaf cards for one level. Normals point out of the crown so it shades as one soft volume;
 * extra = [sway, shade] per vertex.
 */
export function cards(clusters,crown,{size,tiles,rnd,least=1}){
 const pos=[],nor=[],uv=[],index=[],extra=[]
 for(const {centre:c,n} of clusters){
  if(n<least)continue
  const out=[0,1,2].map(k=>(c[k]-crown.centre[k])/(crown.size[k]*.5)),reach=min(1,hypot(...out)),o=unit(out)
  const up=unit([o[0]+(rnd()-.5)*1.1,o[1]+.35+(rnd()-.5)*1.1,o[2]+(rnd()-.5)*1.1]),r=[rnd()-.5,rnd()-.5,rnd()-.5]
  const side=unit(cross(up,r)),face=cross(side,up),half=size*(.85+.3*rnd()),[tx,ty,ts,tw,th]=tiles[floor(rnd()*tiles.length)],flip=rnd()<.5
  const normal=unit([o[0]+face[0]*.25,o[1]+.35+face[1]*.25,o[2]+face[2]*.25]),v=pos.length/3
  const shade=(.42+.58*reach**1.5)*(.8+.2*max(-1,o[1]))*(.88+.24*rnd())
  for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
   pos.push(...c.map((q,k)=>q+(side[k]*a+up[k]*b)*half));nor.push(...normal)
   uv.push((tx+((flip?-a:a)*.5+.5)*ts)/tw,(ty+(.5-b*.5)*ts)/th)
   extra.push(min(1,(.35+.65*(b*.5+.5))*reach),shade)
  }
  index.push(v,v+1,v+2,v,v+2,v+3)
 }
 return {pos:new Float32Array(pos),nor:new Float32Array(nor),uv:new Float32Array(uv),index:new Uint32Array(index),extra:new Float32Array(extra)}
}
