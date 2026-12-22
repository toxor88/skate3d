import fs from 'node:fs'
import zlib from 'node:zlib'

// Minimal 8-bit RGB/RGBA PNG decoder, enough for Page.captureScreenshot output.
function decode(file){
  const b=fs.readFileSync(file)
  let p=8,w=0,h=0,ct=0,bd=0
  const idat=[]
  while(p<b.length){
    const len=b.readUInt32BE(p),type=b.toString('latin1',p+4,p+8),data=b.subarray(p+8,p+8+len)
    if(type==='IHDR'){w=data.readUInt32BE(0);h=data.readUInt32BE(4);bd=data[8];ct=data[9]}
    else if(type==='IDAT')idat.push(data)
    p+=12+len
  }
  if(bd!==8)throw new Error('unsupported bit depth '+bd)
  const bpp=ct===6?4:ct===2?3:0
  if(!bpp)throw new Error('unsupported colour type '+ct)
  const raw=zlib.inflateSync(Buffer.concat(idat)),stride=w*bpp,out=Buffer.alloc(h*stride)
  for(let y=0;y<h;y++){
    const f=raw[y*(stride+1)],row=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1))
    for(let x=0;x<stride;x++){
      const a=x>=bpp?out[y*stride+x-bpp]:0,up=y?out[(y-1)*stride+x]:0,c=x>=bpp&&y?out[(y-1)*stride+x-bpp]:0
      let v=row[x]
      if(f===1)v+=a
      else if(f===2)v+=up
      else if(f===3)v+=(a+up)>>1
      else if(f===4){const pp=a+up-c,pa=Math.abs(pp-a),pb=Math.abs(pp-up),pc=Math.abs(pp-c);v+=(pa<=pb&&pa<=pc)?a:(pb<=pc?up:c)}
      out[y*stride+x]=v&255
    }
  }
  return {w,h,bpp,px:out}
}

/** Compare two screenshots of the same size. Differences are per pixel, the largest of R, G, B. */
export function diffPng(fileA,fileB){
  const A=decode(fileA),B=decode(fileB)
  if(A.w!==B.w||A.h!==B.h)throw new Error('size differs: '+A.w+'x'+A.h+' vs '+B.w+'x'+B.h)
  let max=0,sum=0,over2=0,over16=0
  const n=A.w*A.h
  for(let i=0;i<n;i++){
    let d=0
    for(let c=0;c<3;c++)d=Math.max(d,Math.abs(A.px[i*A.bpp+c]-B.px[i*B.bpp+c]))
    if(d>max)max=d
    sum+=d
    if(d>2)over2++
    if(d>16)over16++
  }
  return {max,mean:sum/n,over2,over16,pixels:n}
}

if(import.meta.url===new URL(process.argv[1],'file:///').href||process.argv[1]?.endsWith('pngdiff.mjs')){
  const [,,a,b]=process.argv
  if(!a||!b){console.error('usage: node scripts/visual/pngdiff.mjs a.png b.png');process.exit(2)}
  const r=diffPng(a,b)
  console.log(`max=${r.max} mean=${r.mean.toFixed(4)} >2:${r.over2} (${(100*r.over2/r.pixels).toFixed(3)}%) >16:${r.over16}`)
}
