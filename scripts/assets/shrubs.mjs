import {createPack} from './pack.mjs'
import {grow} from './trees.mjs'

// Drought-tolerant shrubs from Poly Haven (CC0), 1.3 to 2 m high, built like the trees.
const searsia={from:'searsia_lucida',wood:/^searsia_lucida$/,leaves:/leaves/,tint:[1,1,.9]}
const othonna={from:'othonna_cerarioides',wood:/^othonna_cerarioides$/,leaves:/leaves/,tint:[1,1,.92]}
const species=[
 {...searsia,id:'shrub0',only:/_a_LOD0/,height:2,cell:[.13,.21,.36],size:[.155,.24,.4]},
 {...searsia,id:'shrub1',only:/_d_LOD0/,height:1.3,cell:[.11,.18,.31],size:[.135,.21,.35]},
 {...othonna,id:'shrub2',only:/_b$/,height:1.5,cell:[.1,.17,.3],size:[.125,.2,.34]}
]
export async function shrubs(source){
 const pack=createPack()
 await grow(source,species,{pack,prefix:'shrub-',radius:.2,tile:512,wood:[[1500,.03],[350,.12],[60,.4]]})
 return pack.write()
}
