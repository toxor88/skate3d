import * as T from 'three'

// Trick selection and grind poses ported from game.js (MACBA) so the Dallas Kink uses the
// same key chords and the same original poses. game.js itself is left untouched.
// Rail-only subset: everything here assumes onRail=true unless stated.
const {PI,sin,cos}=Math
const deg=T.MathUtils.degToRad

export function newGrind(){
 return {plateInput:null,plateSide:0,groove:null,topside:false,mizou:false,makio:false,reverseFoot:false}
}
export function clearGrindInput(G){
 G.plateInput=null
 G.plateSide=0
 G.groove=null
 G.topside=G.mizou=G.makio=G.reverseFoot=false
}
export function copyGrind(G){return {...G,plateInput:G.plateInput&&{...G.plateInput},groove:G.groove&&{...G.groove}}}

// ctx: {railZ, takeoffZ, heading, takeoffFakie}
function approachSide(ctx){
 const delta=ctx.railZ-ctx.takeoffZ
 return Math.abs(delta)>.025?Math.sign(delta):Math.sign(sin(ctx.heading))||Math.sign(cos(ctx.heading))
}
export {approachSide}
function plateOrientation(G,ctx){
 return (G.topside?-1:1)*(ctx.takeoffFakie?-1:1)
}
function straightRail(ctx){
 return Math.abs(ctx.takeoffZ-ctx.railZ)<=.025&&Math.abs(sin(ctx.heading))<=sin(deg(2))
}
// The approach selects the plate foot. The opposite arrow reverses the other skate.
export function resolvePlateGrind(G,ctx){
 if(!G.plateInput||!ctx)return
 const {arrow,reverseOnRail}=G.plateInput
 if(straightRail(ctx)){
  G.plateSide=reverseOnRail?-arrow:arrow
 }else{
  G.plateSide=approachSide(ctx)*Math.sign(cos(ctx.heading))*plateOrientation(G,ctx)
 }
 G.reverseFoot=G.plateInput.arrow!==G.plateSide
}
// game.js selectGrind(code,input); fakie only matters for the bare-X case.
export function selectGrind(G,code='',input,fakie=false,ctx=null){
 const up=input.has('ArrowUp'),down=input.has('ArrowDown')
 const shift=input.has('ShiftLeft')||input.has('ShiftRight')
 const side=Number(input.has('ArrowRight'))-Number(input.has('ArrowLeft'))
 if(side&&(!G.plateSide||code.startsWith('Arrow')||code.startsWith('Shift')||code==='KeyX')){
  G.groove=null
  G.mizou=down
  G.topside=shift
  // Up selects Soul/Acid, down selects Mizou/Pornstar. Shift selects the topside pair.
  const paired=G.mizou||up
  G.plateInput=paired?{arrow:side,reverseOnRail:input.has('KeyX')}:null
  G.plateSide=side
  G.reverseFoot=false
  G.makio=!G.mizou&&!up
  resolvePlateGrind(G,ctx)
 }
 else if(!side&&(up||down)){
  const vertical=code==='ArrowDown'||code==='ArrowUp'
  if(G.plateSide&&!vertical)return
  if(!G.groove||vertical||code.startsWith('Shift')){
   clearGrindInput(G)
   const farv=up&&(!down||code==='ArrowUp')
   G.groove={farv,backside:shift}
  }
 }
 else if(!G.groove&&!G.plateSide&&input.has('KeyX'))G.plateSide=fakie?-1:1
}
export function selectChord(G,chord,fakie,ctx){
 clearGrindInput(G)
 selectGrind(G,chord.code,chord.input,fakie,ctx)
 resolvePlateGrind(G,ctx)
}
export function trickName(G){
 const {groove,plateSide,mizou,reverseFoot,topside,makio}=G
 if(groove)return (groove.backside?'Backside ':'')+(groove.farv?'Farv':'Royale')
 if(!plateSide)return 'Frontside'
 const side=plateSide<0?'Bal ':'Jobb '
 if(mizou&&reverseFoot)return side+(topside?'Top Pornstar':'Pornstar')
 if(reverseFoot)return side+(topside?'Top Acid':'Acid')
 if(makio)return side+(topside?'Fishbrain':'Makio')
 if(mizou)return side+(topside?'Sweatstance':'Mizou')
 return side+(topside?'Topsoul':'Soul')
}
export function isTopsoul(G){
 return !!G.plateSide&&G.topside&&!G.mizou&&!G.makio&&!G.reverseFoot&&!G.groove
}
function grooveDirection(G,ctx){
 return (G.groove.backside?1:-1)*ctx.approach*Math.sign(cos(ctx.heading))
}
// game.js placeGrindFoot() with blend=1 and onRail=true, returned as a pose.
// ctx: {backwards, approach, heading}
export function grindPose(G,side,ctx){
 const {plateSide,groove,makio,mizou,reverseFoot,topside}=G
 const backwards=ctx.backwards
 const dir=backwards?-1:1
 const soul=side===plateSide
 const mirror=groove?grooveDirection(G,ctx):1
 const onRail=true
 const mizouSpacing=!reverseFoot ? .70 : topside ? .38
  : backwards ? (onRail ? .354 : .33) : (onRail ? .40 : .37)
 const xGoal=groove ? side*.25*dir*mirror : makio ? (soul ? 0 : -.16*dir) : mizou ? (soul ? .5 : -.5)*mizouSpacing*dir : plateSide ? (soul ? -1 : 1)*(topside ? .30 : .215)*dir : -side*.215
 const acidLead=reverseFoot&&!mizou&&!soul
 const angled=plateSide&&!mizou&&!makio&&!reverseFoot
 const rearMizou=mizou&&!soul
 const rearDirection=reverseFoot?-plateSide:plateSide
 const grooveRoll=(groove?.farv?mirror:-mirror)*deg(42)
 const banked=groove||rearMizou
 const roll=acidLead ? side*deg(35) : topside&&angled&&!soul ? plateSide*deg(30) : groove ? grooveRoll : soul?side*deg(topside?75:25):rearMizou?rearDirection*dir*deg(56):0
 const plateY=.065,plateZ=side*.048
 const acidLift=onRail ? .0252 : topside ? .0242 : .0235
 const pornstarLift=onRail ? (backwards ? .0393 : .0461)
  : topside ? (backwards ? .0432 : .0474) : (backwards ? .0449 : .0494)
 const farvLift=onRail ? (side===mirror ? .028 : .0282) : .0312
 const ledgeLift=groove?.farv ? farvLift
  : rearMizou&&reverseFoot ? pornstarLift
  : acidLead ? acidLift
  : (topside ? (rearMizou ? .0393 : .0304) : makio&&soul ? .0102 : banked ? .03 : 0)
 const topFoot=topside&&soul
 const yGoal=topFoot ? .0503
  : ledgeLift+(soul ? .035-(plateY*cos(roll)-plateZ*sin(roll)) : 0)
 const zGoal=topFoot ? -side*.0396
  : soul ? -(plateY*sin(roll)+plateZ*cos(roll)) : 0
 const lifted=makio&&!soul
 const toe=soul?0:acidLead?plateSide*deg(80):angled?-plateSide*PI/4:mizou?rearDirection*PI/2:PI/2*dir*mirror
 return {
  x:xGoal,y:lifted?.49:yGoal,z:lifted?.31*side:zGoal,
  roll:lifted?-.54*side:roll,toe:lifted?-.32*side:toe,pitch:lifted?-1.08:0
 }
}
