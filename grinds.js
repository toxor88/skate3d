// @ts-check
import * as T from 'three'

/**
 * Grind state: which trick the pressed keys select. Created by newGrind().
 * plateSide: -1 left foot / +1 right foot is the plate (soul) foot, 0 = none yet.
 * @typedef {object} Grind
 * @property {{arrow:number,reverseOnRail:boolean}|null} plateInput  buffered arrow input, resolved against the rail on takeoff
 * @property {number} plateSide
 * @property {{farv:boolean,backside:boolean}|null} groove  Farv / Royale (set instead of a plate foot)
 * @property {boolean} topside
 * @property {boolean} mizou
 * @property {boolean} makio
 * @property {boolean} reverseFoot  Acid / Pornstar family: the other skate is reversed
 */
/**
 * Rail geometry seen from the takeoff, in rail-aligned coordinates.
 * @typedef {object} RailCtx
 * @property {number} railZ  lateral position of the rail
 * @property {number} takeoffZ  lateral position at takeoff
 * @property {number} heading  travel heading relative to the rail axis (rad)
 * @property {boolean} takeoffFakie  rolling backwards at takeoff, after any 180
 * @property {boolean} [ledge]  a ledge instead of a rail (no straight-on case); railZ is then the ledge centre
 */
/**
 * What grindPose needs to place a foot.
 * @typedef {object} PoseCtx
 * @property {boolean} backwards  fakie (alley-oop): the rider's body faces against the travel
 * @property {number} approach  +1 = low-Z edge, -1 = high-Z edge
 * @property {number} heading  travel heading relative to the rail axis (rad)
 * @property {boolean} [onRail]  default true; false = ledge (different clearances, boot pitch)
 * @property {number} [soulRoll]  lean of an ordinary Soul's plate foot in degrees (default 25)
 * @property {number} [edge]  ledge edge the rider is on, +1 / -1 (default 1; only matters on ledges)
 */
/**
 * A key chord that selects or switches a trick.
 * @typedef {object} Chord
 * @property {string} code  the key that triggered it
 * @property {Set<string>} input  every key held at that moment
 */
/**
 * A skate pose in the rider's frame.
 * @typedef {object} Pose
 * @property {number} x @property {number} y @property {number} z
 * @property {number} roll @property {number} toe @property {number} pitch
 */

// Trick selection, trick names and grind poses, shared by game.js (MACBA: rails and ledges)
// and dallas.js (rails only). This is the one place to change a trick, its keys or its stance.
// The caller owns the Grind state and the rail geometry; nothing here touches the DOM or a scene.
const {PI,sin,cos}=Math
const deg=T.MathUtils.degToRad

/** @returns {Grind} */
export function newGrind(){
 return {plateInput:null,plateSide:0,groove:null,topside:false,mizou:false,makio:false,reverseFoot:false}
}
/** @param {Grind} G */
export function clearGrindInput(G){
 G.plateInput=null
 G.plateSide=0
 G.groove=null
 G.topside=G.mizou=G.makio=G.reverseFoot=false
}
/** @param {Grind} G @returns {Grind} */
export function copyGrind(G){return {...G,plateInput:G.plateInput&&{...G.plateInput},groove:G.groove&&{...G.groove}}}

/** @param {RailCtx} ctx @returns {number} */
function approachSide(ctx){
 const delta=ctx.railZ-ctx.takeoffZ
 return Math.abs(delta)>.025?Math.sign(delta):Math.sign(sin(ctx.heading))||Math.sign(cos(ctx.heading))
}
export {approachSide}
/** @param {Grind} G @param {Pick<RailCtx,'takeoffFakie'>} ctx */
function plateOrientation(G,ctx){
 return (G.topside?-1:1)*(ctx.takeoffFakie?-1:1)
}
/**
 * Which side (-1 / +1, relative to travel) the rail must be on for the selected plate foot.
 * @param {Grind} G @param {boolean} takeoffFakie
 */
export function requiredSide(G,takeoffFakie){
 return -G.plateSide*plateOrientation(G,{takeoffFakie})
}
/** @param {RailCtx} ctx */
function straightRail(ctx){
 if(ctx.ledge)return false
 return Math.abs(ctx.takeoffZ-ctx.railZ)<=.025&&Math.abs(sin(ctx.heading))<=sin(deg(2))
}
/**
 * The plate foot was chosen by hand and the rail is on its wrong side (ledges and angled rails).
 * @param {Grind} G @param {RailCtx|null|undefined} ctx
 */
export function wrongSide(G,ctx){
 if(!G.plateSide||!ctx||G.plateInput||straightRail(ctx))return false
 // Relative to travel, before the jump or any magnetic correction.
 return (ctx.takeoffZ-ctx.railZ)*Math.sign(cos(ctx.heading))*requiredSide(G,ctx.takeoffFakie)<=0
}
// The approach selects the plate foot. The opposite arrow reverses the other skate.
/** @param {Grind} G @param {RailCtx|null|undefined} ctx */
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
/**
 * @param {Grind} G
 * @param {string} code  the key that triggered the selection ('' = none)
 * @param {Set<string>} input  keys currently held
 * @param {boolean} [fakie]
 * @param {RailCtx|null} [ctx]
 * @param {string} [reverseKey]  key that reverses the other skate / picks the bare plate foot
 */
export function selectGrind(G,code='',input,fakie=false,ctx=null,reverseKey='KeyX'){
 const up=input.has('ArrowUp'),down=input.has('ArrowDown')
 const shift=input.has('ShiftLeft')||input.has('ShiftRight')
 const side=Number(input.has('ArrowRight'))-Number(input.has('ArrowLeft'))
 if(side&&(!G.plateSide||code.startsWith('Arrow')||code.startsWith('Shift')||code===reverseKey)){
  G.groove=null
  G.mizou=down
  G.topside=shift
  // Up selects Soul/Acid, down selects Mizou/Pornstar. Shift selects the topside pair.
  const paired=G.mizou||up
  G.plateInput=paired?{arrow:side,reverseOnRail:input.has(reverseKey)}:null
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
 else if(!G.groove&&!G.plateSide&&input.has(reverseKey))G.plateSide=fakie?-1:1
}
/**
 * Reads the chord a key press adds to the held keys. Buffering the whole chord means,
 * for example, that Up + Left does not start a Farv first.
 * @param {string} code  the key that was pressed
 * @param {Set<string>} keys  every key currently held
 * @param {string} [reverseKey]
 * @returns {Chord|undefined}
 */
export function readChord(code,keys,reverseKey='KeyX'){
 if(code==='KeyF')return {code,input:new Set()}
 if(!code.startsWith('Arrow')&&!code.startsWith('Shift')&&code!==reverseKey)return
 if(![...keys].some(k=>k.startsWith('Arrow')))return
 const input=new Set(keys)
 // Last pressed direction wins briefly overlapping key presses.
 if(code==='ArrowLeft')input.delete('ArrowRight')
 if(code==='ArrowRight')input.delete('ArrowLeft')
 if(code==='ArrowUp')input.delete('ArrowDown')
 if(code==='ArrowDown')input.delete('ArrowUp')
 return {code,input}
}
/** @param {Grind} G @param {Chord} chord @param {boolean} fakie @param {RailCtx|null|undefined} ctx @param {string} [reverseKey] */
export function selectChord(G,chord,fakie,ctx,reverseKey='KeyX'){
 clearGrindInput(G)
 selectGrind(G,chord.code,chord.input,fakie,ctx,reverseKey)
 resolvePlateGrind(G,ctx)
}
// Sliding backwards (fakie) is an alley-oop: the same trick, prefixed with "AO".
// The alley-oop topside Mizou (Sweatstance) has its own name: Kindgrind.
/** @param {Grind} G @param {boolean} [alleyOop] @returns {string} */
export function trickName(G,alleyOop=false){
 if(!alleyOop)return baseTrickName(G)
 const {groove,plateSide,mizou,reverseFoot,topside}=G
 if(!groove&&plateSide&&mizou&&topside&&!reverseFoot)return (plateSide<0?'Bal ':'Jobb ')+'Kindgrind'
 return 'AO '+baseTrickName(G)
}
/** @param {Grind} G @returns {string} */
function baseTrickName(G){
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
/** @param {Grind} G */
export function isTopsoul(G){
 return !!G.plateSide&&G.topside&&!G.mizou&&!G.makio&&!G.reverseFoot&&!G.groove
}
/** @param {Grind} G */
export function isSoul(G){
 return !!G.plateSide&&!G.topside&&!G.mizou&&!G.makio&&!G.reverseFoot&&!G.groove
}
/** Grinds that use the clip-based (video) animation and stance: Topsoul, and Soul without the topside foot. @param {Grind} G */
export function usesClipPose(G){
 return isTopsoul(G)||isSoul(G)
}
/** @param {Grind} G @param {Pick<PoseCtx,'approach'|'heading'>} ctx */
export function grooveDirection(G,ctx){
 const groove=/** @type {NonNullable<Grind['groove']>} */(G.groove)
 return (groove.backside?1:-1)*ctx.approach*Math.sign(cos(ctx.heading))
}
// game.js placeGrindFoot() with blend=1, returned as a pose. Rails and ledges (ctx.onRail).
/** @param {Grind} G @param {number} side  1 / -1: which skate @param {PoseCtx} ctx @returns {Pose} */
export function grindPose(G,side,ctx){
 const {plateSide,groove,makio,mizou,reverseFoot,topside}=G
 // Fakie: the rider's body is already turned around (dallas.js placeRider), so the
 // stance stays exactly the forward one in the body frame; only the groove side and
 // the ledge pitch, which are defined relative to the rail, follow the body's facing.
 const facing=ctx.backwards?-1:1
 const onRail=ctx.onRail!==false
 const edge=ctx.edge??1
 const soul=side===plateSide
 const mirror=groove?grooveDirection(G,ctx)*facing:1
 // Leave about 1 cm between the Aeon shells in Pornstar. The rear boot
 // sits at a different angle on a ledge.
 const mizouSpacing=!reverseFoot ? .70 : topside ? .38 : onRail ? .40 : .37
 const xGoal=groove ? side*.25*mirror : makio ? (soul ? 0 : -.16) : mizou ? (soul ? .5 : -.5)*mizouSpacing : plateSide ? (soul ? -1 : 1)*(topside ? .30 : .215) : -side*.215
 // Acid keeps the trailing Soul foot and loads the leading outside groove.
 const acidLead=reverseFoot&&!mizou&&!soul
 const angled=plateSide&&!mizou&&!makio&&!reverseFoot
 const rearMizou=mizou&&!soul
 // Reverse both yaw and local bank to keep the rear cuff leaning toward the front foot.
 const rearDirection=reverseFoot?-plateSide:plateSide
 // Farv loads the outer edge of the leading skate, Royale the trailing one.
 const grooveRoll=(groove?.farv?mirror:-mirror)*deg(42)
 const banked=groove||rearMizou
 const roll=acidLead ? side*deg(35) : topside&&angled&&!soul ? plateSide*deg(30) : groove ? grooveRoll : soul?side*deg(topside?75:(ctx.soulRoll??25)):rearMizou?rearDirection*deg(56):0
 // Ordinary soul grinds rest on the underside of the outer plate.
 const plateY=.065,plateZ=side*.048
 // Clearance measured on the Aeon FBX meshes at the ledge lip.
 const acidLift=onRail ? .0252 : topside ? .0242 : .0235
 const pornstarLift=onRail ? .0461 : topside ? .0474 : .0494
 const farvLift=onRail ? (side===mirror ? .028 : .0282) : .0312
 const ledgeLift=groove?.farv ? farvLift
  : rearMizou&&reverseFoot ? pornstarLift
  : acidLead ? acidLift
  : !onRail ? (soul ? .011 : angled ? (topside ? .0271 : .022) : groove ? .0318 : rearMizou ? (topside ? .0449 : .0433) : .0085)
  : (topside ? (rearMizou ? .0393 : .0304) : makio&&soul ? .0102 : banked ? .03 : 0)
 // At 75 degrees the frame rests on top and the plate hooks over the side.
 // Aeon FBX contact offsets relative to the rider (35 mm below the lip),
 // fitted separately to the 33 mm rail radius and the 11 mm ledge bevel.
 const topFoot=topside&&soul
 const yGoal=topFoot ? (onRail ? .0503 : .0516)
  : ledgeLift+(soul ? .035-(plateY*cos(roll)-plateZ*sin(roll)) : 0)
 const zGoal=topFoot ? -side*(onRail ? .0396 : .0678)
  : soul ? -(plateY*sin(roll)+plateZ*cos(roll)) : 0
 const lifted=makio&&!soul
 const toe=soul?0:acidLead?plateSide*deg(80):angled?-plateSide*PI/4:mizou?rearDirection*PI/2:PI/2*mirror
 // On a ledge the rear boot tilts toward the lip.
 const pitch=!soul&&!onRail?-(acidLead ? deg(23) : angled ? deg(12) : banked ? .19 : .58)*Math.sign(toe*facing*cos(ctx.heading)*edge):0
 return {
  x:xGoal,y:lifted?.49:yGoal,z:lifted?.31*side:zGoal,
  roll:lifted?-.54*side:roll,toe:lifted?-.32*side:toe,pitch:lifted?-1.08:pitch
 }
}
