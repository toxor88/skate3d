import * as T from 'three'
import {H} from './path.js'
import {createBuildingDetails} from './building-details.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Inland Southern California streets beyond the rideable bounds: two instanced box
 * batches for the architecture, no additional shadow pass. Entrances and roof fittings
 * come from dallas/building-details.js and go through the LOD system.
 */
export function createNeighbourhood({scene,cement,lightFrom,streetLight,streetPack,canvasTexture,mergeGeometries,lod,day}){
 const details=createBuildingDetails({canvasTexture,mergeGeometries,glow:day.signs})
 let house=0
 // Inland Southern California streets beyond the rideable bounds. Two
 // instanced box batches for the architecture; no additional shadow pass.
 function neighbourhood(){
  let seed=3957
  const rnd=()=>(seed=seed*16807%2147483647)/2147483647
  const masonry=[],windows=[],o=new T.Object3D()
  const metal=0x34363a,frame=0xada99d
  function apartments(x,z,y,turn,bays,levels,stucco,roof,entrance=true){
   const pitch=3.36,w=bays*pitch,h=levels*3.06,depth=10.4
   function part(u,v,d,sx,sy,sz,col,tilt=0,group=masonry,finish=0){
    o.position.set(x+u*cos(turn)+d*sin(turn),y+v,z-u*sin(turn)+d*cos(turn))
    o.rotation.set(tilt,turn,0,'YXZ')
    o.scale.set(sx,sy,sz)
    o.updateMatrix()
    group.push([o.matrix.clone(),new T.Color(col),finish])
   }
   part(0,(h-5)*.5,-depth*.5,w,h+5,depth,stucco,0,masonry,1)
   for(let f=1;f<levels;f++){
    part(0,3.06*f-.11,.048,w,.105,.15,0x948574)
    part(0,3.06*f,.056,w,.105,.18,stucco)
   }
   part(0,.27,.09,w,.54,.2,0x897e70)
   for(const side of [-1,1]){
    part(side*(w*.5-.19),h*.5,.1,.38,h,.32,0xc0ad98)
    part(side*(w*.5-.48),h*.5,.16,.085,h,.13,0x67594b)
    const pipe=side*(w*.5-.35)
    part(pipe,h*.5,.315,.095,h,.097,0x857867)
    for(let f=0;f<levels;f++)part(pipe,.74+3.06*f,.32,.128,.045,.122,metal)
    for(let j=0;j<levels;j++)for(const dz of [-2.7,-7.3]){
     part(side*(w*.5+.053),j*3.06+1.62,dz,.12,1.48,1.39,frame)
     part(side*(w*.5+.12),j*3.06+1.62,dz,.03,1.37,1.29,0x3b4146,0,windows)
    }
   }
   part(0,h-.19,.06,w+.1,.33,.13,0x645546)
   part(0,h,-depth*.5,w+.94,.23,depth+.86,0x47372d)
   if(roof){
    for(const side of [-1,1]){
     part(0,h+.81,-depth*.5+side*2.85,w+1.04,.21,5.94,roof,side*.244,masonry,2)
     part(0,h+.14,-depth*.5+side*5.69,w+1.14,.18,.18,0x633626)
    }
    part(0,h+1.53,-depth*.5,w+1.05,.23,.31,0x864533)
   }else{
    part(0,h+.16,-depth*.5,w+.22,.28,depth+.17,frame)
    part(-w*.26,h+.79,-4,2.1,1.3,1.9,0x86847c)
    for(let j=0;j<5;j++)part(-w*.26,h+.5+j*.16,-3.04,1.9,.08,.08,metal)
   }
   // Condenser units: grouped on flat roofs, single ones on brackets between the windows.
   const put=(model,u,v,d,{face=0,size=[1,1,1],limits=[14,45,170],color=null}={})=>lod.place(model,new T.Matrix4().compose(
    new T.Vector3(x+u*cos(turn)+d*sin(turn),y+v,z-u*sin(turn)+d*cos(turn)),
    new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),turn+face),new T.Vector3(...size)),{limits,color})
   const unit=(u,v,d,face=0,size=1)=>put(streetPack.models.aircon,u,v,d,{face,size:[size,size,size]})
   if(!roof)for(let i=0;i<5;i++)unit(w*(.06+.085*i),h+.12,-2.6-(i%2)*2.1,i%2?PI:0,1.25)
   const flue=w*(rnd()-.5)*.73
   part(flue,h+.98,-3,.68,2.32,.81,stucco)
   part(flue,h+2.17,-3,.87,.13,.98,metal)
   const offset=rnd()>.5?0:1
   // The entrance takes the ground floor of the bay without balcony nearest the middle.
   const id=house++,door=entrance?[...Array(bays).keys()].filter(i=>(i+offset)%3!==1).sort((a,b)=>Math.abs(a-(bays-1)/2)-Math.abs(b-(bays-1)/2))[0]:-1
   const {models,plates}=details
   if(door>=0){
    const u=pitch*(door+.5-bays*.5),wall=new T.Color(stucco).lerp(new T.Color(1,1,1),.55)
    put(models.entrance,u,0,0,{limits:[22,60,260],color:wall})
    put(plates[id],u,0,0,{limits:[70]})
    put(models.mailboxes,u+2.5,-.02,2.1,{face:-.12,limits:[24,90]})
   }
   roofFittings(id)
   function roofFittings(id){
    // Own random series: the windows keep theirs.
    let state=881+id*97
    const r=()=>(state=state*16807%2147483647)/2147483647,far=[26,190]
    // Height of the roof d metres in front of the wall (negative = behind it).
    const top=d=>roof?h+.92-(Math.abs(d+depth*.5)-2.85)*.249:h+.3
    put(models.pots,flue,h+2.23,-3,{limits:far})
    for(let k=0;k<3;k++){const d=-1.4-r()*7.4;put(models.stack,w*(-.42+.3*k+.1*r()),top(d),d,{limits:[24,120]})}
    const back=-depth*.5-(roof?1.2:2.6)
    put(models.antenna,w*(.18+.2*r()),top(back),back,{face:r()*6.3,limits:[30,210]})
    for(let k=0;k<2;k++){const d=-.9-r()*1.6;put(models.dish,w*(-.4+.62*k+.12*r()),top(d),d,{face:2.6+.5*r()-turn,limits:far})}
    if(roof){
     for(const side of [-1,1])put(models.gutter,0,h+.13,-depth*.5+side*5.84,{size:[w+1.14,1,1],limits:[30,200]})
     for(let k=0;k<2;k++)put(models.turbine,w*(-.2+.42*k+.08*r()),top(-3.6),-3.6,{size:[1.35,1.35,1.35],limits:far})
    }else{
     put(models.hatch,-w*.26+.3,h+.3,-3.02,{limits:[150]})
     put(models.duct,w*.3,h+.3,-6.8,{face:PI/2,limits:[26,170]})
     for(let k=0;k<2;k++)put(models.skylight,w*(-.05+.2*k),h+.3,-7.6,{limits:far})
     // A low parapet with a metal cap around the flat roof.
     for(const [u,d,sx,sz] of [[0,.02,w+.3,.24],[0,-depth-.02,w+.3,.24],[-w*.5-.03,-depth*.5,.24,depth+.28],[w*.5+.03,-depth*.5,.24,depth+.28]]){
      part(u,h+.44,d,sx,.44,sz,stucco)
      part(u,h+.68,d,sx+.08,.05,sz+.08,metal)
     }
    }
   }
   for(let i=1;i<bays;i++){
    if((i+offset)%3===1||(i-1+offset)%3===1)continue
    for(let j=0;j<levels;j++)if((i*7+j*5+bays)%4<2&&!(j===0&&(i===door||i===door+1)))unit(pitch*(i-bays*.5),3.06*j+.35,.27)
   }
   for(let i=0;i<bays;i++){
    const u=pitch*(i+.5-bays*.5),balcony=(i+offset)%3===1
    if(balcony)for(const edge of [-1,1])part(u+edge*1.41,h*.5,.71,.13,h,1.45,stucco)
    for(let j=0;j<levels;j++){
     const floor=j*3.06,sy=balcony?2.16:1.43,v=floor+2.38-sy*.5
     // No window behind the entrance; the random numbers are drawn all the same.
     if(i===door&&j===0){rnd();rnd();rnd();continue}
     part(u,v,.045,2.26,sy+.17,.115,0x514d47)
     part(u,v,.135,2.13,sy,.076,frame)
     const pane=[0x5a707e,0x737b77,0x8e8d7f,0x334651][Math.floor(rnd()*4)]
     part(u,v,.178,2.03,sy-.11,.023,pane,0,windows)
     const blind=.08+(.04+rnd()**2*.67)*sy
     part(u,v+sy*.5-blind*.5,.196,2.01,blind,.02,rnd()<.6?0xafa692:0x7b7e76,0,masonry,3)
     part(u,v+sy*.5-blind,.21,2.02,.024,.032,0x534e49)
     part(u,v+sy*.5+.09,.145,2.34,.096,.32,frame)
     for(const side of [-1,1])part(u+side*1.092,v,.117,.086,sy,.27,frame)
     part(u,v,.214,.062,sy,.057,frame)
     part(u,v-sy*.5,.146,2.28,.105,.32,frame)
     if(!balcony)continue
     part(u,floor+.06,.74,2.96,.21,1.51,0xb6ab94)
     part(u,floor+1.08,1.41,2.84,.069,.056,metal)
     part(u,floor+.24,1.41,2.84,.05,.05,metal)
     for(let k=-5;k<=5;k++)part(u+k*.246,floor+.65,1.41,.039,.86,.036,metal)
     if(rnd()<.6){
      part(u+.8,floor+.41,.98,.44,.53,.42,0x78442f)
      part(u+.8,floor+.68,.98,.51,.08,.49,0x985e42)
      for(let k=0;k<8;k++){
       const a=k*2.4+i
       part(u+.8+.145*cos(a),floor+.82+.085*sin(3*a),.98+.13*sin(a),.052,.37,.075,k%2?0x57623e:0x495b2e,.6*sin(a))
      }
     }
    }
   }
  }
  // The front projects at most 1.55 m from each facade.
  apartments(-45,-31,H,PI/2,5,3,0xc0ad95,0x984f35)
  apartments(-47,-11,H,PI/2,5,2,0xd7c9ae,0xad6241)
  apartments(-44,7,H,PI/2,4,3,0xbcb8aa,0)
  apartments(-49,26,H,PI/2,6,2,0xcbb89d,0x904634)
  apartments(-30,-50,H,0,5,3,0xbab5a5,0)
  apartments(-8,-49,H,0,6,2,0xe1ccad,0x95553b)
  apartments(13,-52,H-.02,0,5,3,0xcebba6,0x994528)
  apartments(36,-48,H-.04,0,6,2,0xc9c1b6,0)
  apartments(57,-52,0,0,5,3,0xd7ba93,0x925034,false) // on the slope: its ground floor is half buried
  function draw(parts,mat){
   const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,parts.length)
   const finish=new Float32Array(parts.length)
   parts.forEach(([matrix,c,f],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,c);finish[i]=f})
   mesh.geometry.setAttribute('finish',new T.InstancedBufferAttribute(finish,1))
   mesh.computeBoundingSphere()
   scene.add(mesh)
  }
  const plaster=new T.MeshLambertMaterial({color:0xe6e1d9})
  plaster.onBeforeCompile=sh=>{
   sh.uniforms.stone={value:cement.map}
   sh.vertexShader='attribute float finish; varying vec4 panel; varying vec2 extent;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    vec3 local=position*size;
    panel=vec4(local,finish);
    extent=vec2(size.y*.5-local.y,local.y+size.y*.5-5.);
   `)
   sh.fragmentShader='uniform sampler2D stone; varying vec4 panel; varying vec2 extent;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 wallUV=vec2(panel.x+panel.z,panel.y);
    float grain=texture2D(stone,wallUV*.36).g;
    float courses=panel.y*24.;
    float bands=1.-smoothstep(.15,.83,fwidth(courses));
    if(abs(panel.w-1.)<.25){
     float wash=texture2D(stone,wallUV*vec2(.21,.042)).g;
     float eave=exp(-max(0.,extent.x)*1.84);
     float soil=exp(-max(0.,extent.y)*2.)*(.76+wash);
     float sill=mod(extent.y,3.06);
     float recess=exp(-abs(sill-2.44)*8.)*.26+exp(-abs(sill-.84)*11.)*.13;
     diffuseColor.rgb*=clamp(.72+.5*grain+.5*wash,.72,1.15)*(1.-.48*eave)*(1.-.43*soil)*(1.-recess);
    }else if(abs(panel.w-2.)<.25){
     vec2 tile=panel.xz*vec2(4.4,2.84);
     vec2 fade=1.-smoothstep(vec2(.18),vec2(.85),fwidth(tile));
     diffuseColor.rgb*=(.86+.15*cos(6.283*tile.x)*fade.x)*(.93+.14*(fract(tile.y)-.5)*fade.y);
    }else if(panel.w>2.75){
     diffuseColor.rgb*=.79+.2*bands*sin(courses*6.283);
    }
   `)
  }
  const glass=lightFrom(new T.MeshStandardMaterial({metalness:.06,roughness:.085}),streetLight,1.15)
  // Project the eye ray through each pane onto a shallow virtual room.
  glass.onBeforeCompile=sh=>{
   sh.vertexShader='varying vec3 roomRay; varying vec2 paneUV; varying float roomSeed;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 eye=(instanceMatrix*vec4(position,1.)).xyz-cameraPosition;
    vec3 axis=normalize(abs(normal.x)>.5?instanceMatrix[2].xyz:instanceMatrix[0].xyz);
    roomRay=vec3(dot(eye,axis),eye.y,abs(dot(eye,normalize(cross(axis,vec3(0.,1.,0.))))));
    if(abs(normal.x)>.5)roomRay.x*=-sign(normal.x);
    paneUV=uv;
    roomSeed=fract(sin(dot(instanceMatrix[3].xyz,vec3(17.7,21.5,8.2)))*1437.55);
   `)
   sh.fragmentShader='varying vec3 roomRay; varying vec2 paneUV; varying float roomSeed;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 origin=(paneUV-.5)*vec2(2.,1.5);
    vec2 slope=roomRay.xy/max(.03,roomRay.z);
    vec2 bound=(vec2(1.64,1.32)-sign(slope)*origin)/max(abs(slope),vec2(.0001));
    float depth=min(2.7,min(bound.x,bound.y));
    vec2 hit=origin+slope*depth;
    float light=step(${day.rooms?'.5':'.79'},roomSeed);
    float drape=smoothstep(.72,.8,abs(origin.x+.14*slope.x)+.31*roomSeed);
    float pleat=.68+.18*sin(48.*(origin.x+.14*slope.x));
    vec3 inside=mix(vec3(.23,.27,.31),vec3(.62,.42,.25),light);
    inside*=mix(.48,1.,smoothstep(-1.28,.6,hit.y))*(depth<2.7?.65:1.);
    if(hit.y<-.53&&abs(hit.x-.36)<.83)inside*=.34;
    ${day.rooms?`totalEmissiveRadiance+=light*${day.rooms.toFixed(2)}*mix(inside*vec3(1.,.8,.55),vec3(.34,.2,.1)*pleat,drape);`:''}
    diffuseColor.rgb*=mix(inside,vec3(.75,.68,.59)*pleat,drape);
   `)
   if(streetLight){
    sh.uniforms.streetView={value:streetLight}
    sh.fragmentShader='uniform sampler2D streetView;\n'+sh.fragmentShader.replace('#include <aomap_fragment>',`
     #include <aomap_fragment>
     vec3 incoming=-normalize(vViewPosition);
     vec3 reflected=normalize(reflect(incoming,normal)*mat3(viewMatrix));
     vec3 street=texture2D(streetView,equirectUv(reflected)).rgb;
     float edgeLight=pow(1.-clamp(-dot(incoming,normal),0.,1.),5.);
     reflectedLight.indirectSpecular+=min(street,vec3(1.5))*(.21+.48*edgeLight)*vec3(.74,.89,1.);
    `)
   }
  }
  draw(masonry,plaster)
  draw(windows,glass)
 }
 neighbourhood()
 return details.materials
}
