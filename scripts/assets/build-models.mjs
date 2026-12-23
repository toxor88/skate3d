import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {cars} from './cars.mjs'
import {palms} from './palms.mjs'
import {street} from './street.mjs'
import {trees} from './trees.mjs'
import {shrubs} from './shrubs.mjs'
import {debris} from './debris.mjs'

// Builds the Dallas model packs (assets/models/*.glb) from the downloaded source models.
//   node scripts/assets/build-models.mjs <source folder> [pack ...]
// Every source, author and licence is listed in assets/models/LICENSES.txt.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
const [source,...only]=process.argv.slice(2)
const packs={cars,palms,street,trees,shrubs,debris}
if(!source||only.some(k=>!packs[k])){console.error('usage: node scripts/assets/build-models.mjs <source folder> ['+Object.keys(packs).join('|')+' ...]');process.exit(2)}
const out=path.join(root,'assets/models')
fs.mkdirSync(out,{recursive:true})
for(const name of only.length?only:Object.keys(packs)){
 const bytes=await packs[name](source)
 fs.writeFileSync(path.join(out,name+'.glb'),bytes)
 console.log(name+'.glb',(bytes.length/1e6).toFixed(2)+' MB')
}
