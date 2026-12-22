import * as GR from '../grinds.js'
import {LA,B0,LB,railStretch} from './path.js'

const {abs,PI}=Math

// A run starts on the first rail lock and is banked only by a clean landing on the ground.
// Points: 10 per metre of rail + 25 per kink passed, times the multiplier
// (180 → +0.5, 360 → +1, every new grind switched to on the rail → +0.5).
const KINK_S=[0,LA,B0,LB]
export const runPoints=r=>Math.round((10*r.dist+25*r.kinks)*r.mult)

// Goals: checked on every banked run, remembered between visits.
export const goals=[
 {id:'kinks',text:'Három kink egy grindben',done:r=>r.kinks>=3},
 {id:'inspin',text:'360 Inspin Topsoul',done:r=>r.inspinTopsoul},
 {id:'switch',text:'Grind-váltás a korláton',done:r=>r.tricks.size>=2},
 {id:'1000',text:'1000 pont egy menetben',done:r=>runPoints(r)>=1000}
]

/**
 * Score keeping for one game. Everything it needs comes in as arguments so the
 * module has no globals: S is the shared sim state, trickName() the current
 * grind name, isDemo() whether the demo is driving, storage a localStorage.
 */
export function createScoring({S,trickName,isDemo,storage}){
 let best=Number(storage.getItem('dallas-best')||0)
 const goalsDone=new Set(JSON.parse(storage.getItem('dallas-goals')||'[]'))
 const banner={text:'',t:0}
 const showBanner=text=>{banner.text=text;banner.t=2.4}
 function scoreTrick(){
  const name=trickName()
  if(S.run.tricks.size&&!S.run.tricks.has(name))S.run.mult+=.5
  S.run.tricks.add(name)
 }
 function scoreLock(){
  const spin=abs(S.rotation)/PI*.5
  if(!S.run)S.run={dist:0,kinks:0,mult:1,tricks:new Set()}
  S.run.mult+=spin
  if(abs(S.rotation)===2*PI&&S.spinName.includes('Inspin')&&GR.isTopsoul(S.G))S.run.inspinTopsoul=true
  scoreTrick()
 }
 function scoreGrind(s0,s1){
  S.run.dist+=abs(s1-s0)*railStretch(S.rail,s1)
  for(const k of KINK_S)if((s0-k)*(s1-k)<0)S.run.kinks++
 }
 function checkGoals(r){
  if(isDemo())return ''
  const fresh=goals.filter(g=>!goalsDone.has(g.id)&&g.done(r))
  for(const g of fresh)goalsDone.add(g.id)
  if(fresh.length)storage.setItem('dallas-goals',JSON.stringify([...goalsDone]))
  return fresh.map(g=>' · ✓ '+g.text).join('')
 }
 function bankRun(){
  const pts=runPoints(S.run),fresh=checkGoals(S.run)
  S.run=null
  // the demo shows its points but never sets the player's record
  const record=!isDemo()&&pts>best
  if(record){best=pts;storage.setItem('dallas-best',best)}
  showBanner('+'+pts+(record?' · Új rekord!':'')+fresh)
 }
 return {scoreLock,scoreTrick,scoreGrind,bankRun,showBanner,banner,goalsDone,best:()=>best}
}
