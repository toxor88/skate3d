// @ts-check
import * as T from 'three'

const {PI,abs,min,max,cos,sin}=Math

/**
 * One broken-out piece of a concrete edge. `at` and `half` are positions along the edge in metres,
 * `back` and `down` how far the break reaches on the top and on the front face.
 * @typedef {{at:number,half:number,back:number,down:number,rough:number[]}} Chip
 */

const STATIONS=[-1,-.83,-.58,-.36,-.11,.13,.34,.62,.85,1]

/** @param {number} seed */
export function series(seed){
 let state=seed
 return ()=>(state=state*16807%2147483647)/2147483647
}

/**
 * Random chips along an edge from a to b, never overlapping.
 * @param {()=>number} r @param {number} a @param {number} b
 * @param {{gap:number,size:number,skip?:(at:number,half:number)=>boolean}} options  gap = mean distance
 * @returns {Chip[]}
 */
export function chipEdge(r,a,b,{gap,size,skip}){
 const out=[]
 for(let at=a+gap*r();at<b;at+=gap*(.35+1.3*r())){
  // Many nicks, few large breaks.
  const big=r()**3,half=size*(.18+.82*big)*(.75+.5*r()),depth=size*(.09+.32*big)
  if(at-half<a||at+half>b||skip?.(at,half))continue
  // Neighbouring depths follow each other, or the break turns into a row of stripes.
  let level=.6+.4*r()
  const rough=STATIONS.map(()=>level=min(1,max(.45,level+(r()-.5)*.3)))
  out.push({at,half,back:depth*(.7+.6*r()),down:depth*(.6+.7*r()),rough})
  at+=half*2
 }
 return out
}
/** Positions along the edge that need a vertex. @param {Chip[]} chips */
export const chipStations=chips=>chips.flatMap(c=>STATIONS.map(t=>c.at+t*c.half))
/** Size of the break at a position: [back, down]; [0,0] on the sound edge. @param {Chip[]} chips @param {number} at */
export function chipAt(chips,at){
 for(const c of chips){
  const t=(at-c.at)/c.half
  if(abs(t)>1.0001)continue
  let i=0
  while(i<STATIONS.length-2&&t>STATIONS[i+1])i++
  const f=min(1,max(0,(t-STATIONS[i])/(STATIONS[i+1]-STATIONS[i])))
  const rough=c.rough[i]+(c.rough[i+1]-c.rough[i])*f,k=rough*(1-abs(t)**2.6)
  return [c.back*k,c.down*k]
 }
 return [0,0]
}

/** Bend a bead so that it sits on a round post: the ring's x is horizontal, y points away from the post.
 * @param {T.BufferGeometry} g @param {number} radius */
export function saddle(g,radius){
 const p=g.attributes.position
 for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)+Math.sqrt(max(0,radius*radius-p.getX(i)**2)))
 g.computeVertexNormals()
 return g
}

/** An uneven weld bead: a ring in the xz plane, or part of one. The pattern of the ripples follows `turn`.
 * @param {number} radius @param {number} thick @param {number} sides @param {number} steps @param {number} [from] @param {number} [arc] */
export function bead(radius,thick,sides,steps,from=0,arc=PI*2){
 const pos=[],index=[]
 for(let i=0;i<=steps;i++){
  const a=from+arc*i/steps,wave=thick*(1+.24*sin(i*2.4+radius*900)+(i%2?.12:-.1))
  for(let j=0;j<sides;j++){
   const b=j/sides*2*PI,q=radius+wave*cos(b)
   pos.push(q*cos(a),wave*.9*sin(b),q*sin(a))
  }
 }
 for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){
  const k=(j+1)%sides,p=i*sides,q=p+sides
  index.push(p+j,p+k,q+j,q+j,p+k,q+k)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pos.length/3*2).fill(.4),2))
 g.setIndex(index)
 g.computeVertexNormals()
 return g
}
