import * as T from 'three'
import {smooth} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * The far field: flat city ground, a belt of tree crowns that hides its edge and a hazy
 * skyline of low buildings.
 */
export function createFarField({add,canvasTexture,treeline,mergeGeometries,sky,skyLookup,day}){
 // Far field: flat city ground, a belt of tree crowns that hides its edge, and a hazy
 // downtown skyline down the slope. Each is one merged mesh without shadows.
 {
  let fs=23
  const r=()=>(fs=fs*16807%2147483647)/2147483647
  add(new T.RingGeometry(74,520,48).rotateX(-PI/2),new T.MeshLambertMaterial({color:0x56633a}),false).position.set(15,-.5,0)
  // The park boundary is over 100 m away: side views of the scanned trees, two species with
  // four views each (made by scripts/assets/trees.mjs).
  const belt=[],colors=[]
  for(let i=0;i<590;i++){
   const a=r()*PI*2,d=103+r()**1.5*88,x=15+cos(a)*d,z=sin(a)*d
   if((x<96&&abs(z)<86)||x<-45)continue
   const h=3.4+r()**1.5*9,w=h*(.68+r()*.73)
   // The trees fill 97 % (top row) and 75 % (bottom row) of the height of their tile.
   const row=i%5<3?1:0,view=i*7%4,high=h/(row?.97:.75),wide=(high*.8+w*.2)*(i%2?-1:1)
   const crown=new T.PlaneGeometry(abs(wide),high).toNonIndexed(),uv=crown.attributes.uv
   const k=.5+r()*.62
   for(let j=0;j<uv.count;j++){
    const v=uv.getY(j),shade=k*(.45+v*.6)
    const u=wide<0?1-uv.getX(j):uv.getX(j)
    // The file's texture has its first row at v = 0.
    uv.setXY(j,(view+.01+u*.98)/4,(1-v+(row?0:1))/2)
    colors.push(shade*.82,shade,shade*.9)
   }
   // Sunk into the falling ground, so the crowns close the horizon.
   belt.push(crown.rotateY(-PI/2-a).translate(x,high*.5-.85-h*(row?.3:.2),z))
  }
  const boundary=mergeGeometries(belt)
  boundary.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const trees=new T.MeshBasicMaterial({map:treeline,vertexColors:true,alphaTest:.32,color:day.colour(day.far)})
  // Twigs lose coverage in the smaller mip levels. Restore it with distance.
  trees.onBeforeCompile=sh=>{
   sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 footprint=fwidth(vMapUv)*vec2(2048.,1024.);
    diffuseColor.a*=1.+.35*max(0.,log2(max(footprint.x,footprint.y)));
   `)
  }
  trees.customProgramCacheKey=()=>'treeline'
  add(boundary,trees,false)
  // Two overlapping ridgelines beyond the city. Small, irregular notches break up
  // the silhouette. Vertex shading keeps the distant chaparral cheap.
  const ridges=[],tones=[]
  for(let layer=0;layer<2;layer++){
   const radius=layer?380:448
   const ridge=a=>{
    const peak=sin(a*9+layer*7)+.42*sin(a*22)+.17*sin(a*49+2*layer)+.06*cos(a*138)
    const y=radius*(.12-.039*layer+.034*peak+.018*cos(4*a)+r()*.004)
    return [15+radius*cos(a),y,radius*sin(a)]
   }
   let p=ridge(0)
   for(let j=1;j<=1200;j++){
    const q=ridge(j*PI/600),shade=(layer?.57:1)*(.93+.07*smooth(p[1]-q[1],-2,2))
    for(const [pt,top] of [[p,0],[p,1],[q,1],[p,0],[q,1],[q,0]]){
     ridges.push(pt[0],top?pt[1]:-3,pt[2])
     const k=shade*(top?1:.47)
     tones.push(.23*k,.18*k,.30*k)
    }
    p=q
   }
  }
  const ridgeGeo=new T.BufferGeometry()
  ridgeGeo.setAttribute('position',new T.Float32BufferAttribute(ridges,3))
  ridgeGeo.setAttribute('color',new T.Float32BufferAttribute(tones,3))
  add(ridgeGeo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,color:day.colour(day.ridge)}),false)

  // Glass, spandrels, recessed windows and evening office lights in one atlas.
  const facade=canvasTexture(1024,1024,(c,w,h)=>{
   for(let style=0;style<4;style++){
    const x0=style*256
    c.fillStyle=['#354453','#a49489','#253347','#646372'][style]
    c.fillRect(x0,0,256,h)
    for(let j=0;j<32;j++){
     const row=r(),lit=r()<.17
     c.fillStyle=style===1?'#594e50':'#152336'
     c.fillRect(x0,j*32,256,style===3?8:3)
     for(let i=0;i<16;i++){
      const glow=r()<(lit?.46:.048)
      const l=17+row*7+(1-j/32)*17+r()*11
      c.fillStyle=glow?(r()<.4?'#ffe89a':'#ffa764'):'hsl('+(205+style*7)+',25%,'+l+'%)'
      const x=x0+i*16,y=j*32
      c.fillRect(x+1,y+4,style===1?10:14,style===1?20:25)
      c.fillStyle='#151b2d77';c.fillRect(x+1,y+4,14,2+r()*6)
      c.fillStyle='#f9b9a555';c.fillRect(x+1,y+29,15,1)
     }
    }
   }
  })
  const blocks=[],tint=[],trim=[],beacons=[]
  // Own random series for the roofs, so the towers and their windows stay as they are.
  let roofSeed=613
  const roofs=()=>(roofSeed=roofSeed*16807%2147483647)/2147483647
  function tower(a,d,w,h,style){
   const x=15+cos(a)*d,z=sin(a)*d,turn=r()*.55-.28,depth=w*(.65+r()*.45)
   const part=(width,height,len,y)=>new T.BoxGeometry(width,height,len).rotateY(turn).translate(x,y,z)
   const g=new T.BoxGeometry(w,h+2,depth).toNonIndexed(),{uv,normal}=g.attributes
   const warm=r()*.4,k=.36+r()*.75
   for(let i=0;i<uv.count;i++){
    const along=abs(normal.getX(i)),top=abs(normal.getY(i))
    const windows=min(16,Math.round((along?depth:w)/1.9))
    uv.setXY(i,(style*16+.05+uv.getX(i)*(windows-.1))/64,(uv.getY(i)*max(1,Math.round(h/3.3))+Math.floor(w*7)%29)/32)
    const v=k*(top?.42:along?.61:1.25)
    tint.push(v*(1+warm),v,v*(1-warm))
   }
   blocks.push(g.rotateY(turn).translate(x,h/2-1,z))
   trim.push(part(w+.45,.65,depth+.45,h),part(w*.52,1.3+r()*2,depth*.64,h+.65))
   // Lift houses, cooling units, ducts and tanks, so no roof ends in a straight line.
   const on=(g,u,v)=>trim.push(g.translate(u*w,0,v*depth).rotateY(turn).translate(x,h+.3,z))
   for(let i=0;i<5;i++){
    const size=1.1+roofs()*2.3,tall=.9+roofs()*1.9
    on(new T.BoxGeometry(size*(1+roofs()),tall,size).translate(0,tall/2,0),roofs()*.76-.38,roofs()*.76-.38)
   }
   on(new T.BoxGeometry(w*.42,.55,.7).translate(0,.5,0),.1-roofs()*.2,-.36)
   if(roofs()<.4)on(new T.CylinderGeometry(1.15,1.15,2.1,8,1).translate(0,2,0),roofs()*.6-.3,.28)
   if(roofs()<.6)on(new T.BoxGeometry(.13,4+roofs()*3,.13).translate(0,2.6,0),roofs()*.7-.35,roofs()*.7-.35)
   if(h>54){
    trim.push(part(w*.36,4,depth*.48,h+2.6),part(.35,11,.35,h+6))
    beacons.push(new T.SphereGeometry(.48,6,4).translate(x,h+11.5,z))
   }
   if(style===3)for(let y=4;y<h;y+=6.6)trim.push(part(w+.5,.6,depth+.5,y))
  }
  // Leave a break between clusters for the sunset and a clear line down the stairs.
  for(const [a,d,w,h,style] of [
   [-.42,320,21,47,3],[-.34,295,18,65,2],[-.26,337,29,39,1],[-.18,288,18,50,0],[-.11,305,16,30,3],
   [.17,314,17,36,1],[.25,290,21,50,3],[.315,343,16,74,0],[.38,285,23,39,1],[.46,321,25,84,2],
   [.534,294,16,59,0],[.62,312,21,44,3],[.71,340,19,53,2],[.83,290,27,32,1]
  ])tower(a,d,w,h,style)
  for(let i=0;i<80;i++)tower(i*PI/40,205+r()*52,14+r()*18,8+r()*15,1+i%3)
  const city=mergeGeometries(blocks)
  city.setAttribute('color',new T.Float32BufferAttribute(tint,3))
  // Reflect the same sky in the dark panes. Warm, lit windows keep
  // their interior colour. The blocks have already been merged in world space.
  const glazing=new T.MeshBasicMaterial({map:facade,vertexColors:true})
  glazing.onBeforeCompile=sh=>{
   sh.uniforms.citySky={value:sky}
   sh.uniforms.cityLookup={value:skyLookup}
   sh.vertexShader='varying vec3 facadeRay;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    facadeRay=reflect(normalize(position-cameraPosition),normal);
   `)
   sh.fragmentShader='uniform sampler2D citySky;uniform mat3 cityLookup;varying vec3 facadeRay;\n'+sh.fragmentShader
    .replace('#include <map_fragment>',`
     #include <map_fragment>
     float glass=1.-smoothstep(.0,.13,diffuseColor.r-diffuseColor.b);
     vec3 ray=normalize(facadeRay);
     ray.y=max(.015,ray.y);
     vec3 reflection=texture2D(citySky,equirectUv(cityLookup*ray)).rgb;
     float lit=smoothstep(.2,.45,diffuseColor.r-diffuseColor.b);
     diffuseColor.rgb*=mix(${day.city[0].toFixed(3)},${day.city[1].toFixed(3)},lit);
     diffuseColor.rgb+=glass*reflection*vec3(.039,.061,.084)*${day.city[2].toFixed(3)}*smoothstep(.015,.26,ray.y);
    `)
  }
  add(city,glazing,false)
  add(mergeGeometries(trim),new T.MeshBasicMaterial({color:new T.Color(0x393744).multiply(day.colour(day.far))}),false)
  add(mergeGeometries(beacons),new T.MeshBasicMaterial({color:new T.Color(4,.05,.01)}),false)
 }
 return {}
}
