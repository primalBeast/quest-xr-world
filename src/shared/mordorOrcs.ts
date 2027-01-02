import { DOOM_CAMP, mordorRim, mordorRimDistance, strikeRandom } from "./mordor.ts";
import type { AssetTemplate } from "./schema.ts";

export const MOUNT_DOOM={x:3823.868,z:2995.464} as const;
export const isInsideMordor=(x:number,z:number)=>mordorRimDistance(x,z,mordorRim.ground)>24;
// The asymmetric lip peaks around 210 m out. Include its upper scree apron.
export const isInCaldera=(x:number,z:number)=>Math.hypot(x-MOUNT_DOOM.x,z-MOUNT_DOOM.z)<=330;

// Sea of Nurnen outer shore, rounded to metres from middle-earth/hydrology.json.
// Keep this usable with a bare terrain sampler before an island is installed.
const shore=[
  [5326,5102],[5354,5082],[5411,5012],[5422,4888],[5402,4865],[5354,4854],[5270,4783],[5270,4772],
  [5366,4738],[5416,4696],[5507,4662],[5535,4639],[5580,4647],[5600,4639],[5702,4577],[5733,4574],
  [5809,4597],[5868,4588],[5945,4554],[6018,4501],[6072,4492],[6103,4453],[6162,4419],[6241,4410],
  [6320,4359],[6371,4359],[6487,4314],[6527,4317],[6563,4289],[6614,4269],[6704,4167],[6750,4181],
  [6778,4150],[6789,4097],[6826,4068],[6837,4035],[6874,4063],[6868,4102],[6891,4116],[6882,4142],
  [6908,4164],[6911,4184],[6945,4210],[7026,4215],[7083,4238],[7123,4275],[7159,4368],[7227,4374],
  [7252,4399],[7363,4382],[7388,4393],[7368,4427],[7264,4523],[7224,4535],[7202,4554],[7179,4608],
  [7123,4664],[7089,4732],[7049,4752],[7018,4797],[6888,4834],[6868,4859],[6865,4893],[6815,4927],
  [6820,4955],[6795,4984],[6758,4967],[6716,4981],[6682,4953],[6642,4969],[6600,4950],[6577,4964],
  [6510,4975],[6462,5003],[6416,4995],[6351,5018],[6323,5003],[6309,4950],[6247,4941],[6077,5018],
  [6004,5102],[5945,5145],[5857,5181],[5815,5221],[5688,5243],[5600,5300],[5569,5294],[5538,5303],
  [5498,5269],[5462,5258],[5450,5235],[5459,5207],[5419,5153],[5400,5133],
] as const;

export function isOrcWalkable(x:number,z:number,height:(x:number,z:number)=>number){
  if(!isInsideMordor(x,z)||isInCaldera(x,z))return false;
  const y=height(x,z);
  if(!(y>0))return false;
  if(x>5260&&z>4025&&z<5310&&mordorRimDistance(x,z,shore)>(y<=37?-12:-3))return false;
  // Half a heightmap cell either way. Check both sides to catch narrow crests.
  const dx=Math.max(Math.abs(height(x+3,z)-y),Math.abs(height(x-3,z)-y));
  const dz=Math.max(Math.abs(height(x,z+3)-y),Math.abs(height(x,z-3)-y));
  return Math.hypot(dx,dz)<=3*.58;
}

export const ORC_TEMPLATE_ID="mordor-orc";
export const orcTemplate:AssetTemplate={
  id:ORC_TEMPLATE_ID,name:"Mordor Orc",category:"prop",version:1,
  color:"#554c42",roughness:.78,metalness:.24,interactive:true,movable:true,
  lod:[18,50,140].map((maxDistance,level)=>({level,maxDistance,primitive:"sphere"}))
};
export type OrcRole="patrol"|"guard"|"smith"|"hauler"|"sharpener"|"drummer"|"brawler";
export type OrcKind="mordor-orc"|"uruk"|"snaga"|"tracker";
export interface OrcAppearance {
  kind:OrcKind; height:number; build:"hulking"|"wiry"|"stooped"; hunch:number; armLength:number;
  skinTone:number; scar:"cheek"|"brow"|"crossed"; warPaint:boolean; brow:number; eyeColor:number;
  nose:"flat"|"hooked"|"broad"; ears:"pointed"|"ragged"; tuskSize:number;
  hairStyle:"lank"|"dreadlocks"|"topknot"|"bald"|"wispy white"; hairColor:number;
  armour:"plate"|"scale"|"lamellar"|"chainmail"|"mixed"; armourTint:number;
  pauldron:"jagged"|"spiked"|"plain"|"none"; helmet:"none"|"cap"|"nasal"|"horned"|"closed";
  furCollar:boolean; bracers:boolean; greaves:boolean; boots:"wrapped"|"iron"|"hide";
  weapon:"scimitar"|"sword"|"spear"|"axe"|"hook"|"whip"|"hammer";
  shield:"none"|"round"|"rectangular";
}
export interface OrcProfile {
  id:string; name:string; seed:number; kind:OrcKind; role:OrcRole;
  band:number; camp:{x:number;z:number}; appearance:OrcAppearance;
  stationed?:boolean; place?:string;
}
const camps=[DOOM_CAMP,{x:5250,z:3270},{x:5880,z:3930}];
// Index is persistent. Assign kit deliberately so each band reads differently.
const ranks:[string,OrcKind,OrcRole,OrcAppearance["weapon"],OrcAppearance["helmet"],
  OrcAppearance["hairStyle"],OrcAppearance["shield"]][]=[
  ["Durgash","uruk","patrol","scimitar","none","lank","round"],
  ["Morgulak","mordor-orc","smith","hammer","none","topknot","none"],
  ["Skrit","snaga","hauler","hook","none","bald","none"],
  ["Ghashnak","mordor-orc","guard","spear","nasal","wispy white","rectangular"],
  ["Vrak","tracker","patrol","whip","cap","lank","none"],
  ["Urzog","uruk","guard","axe","horned","dreadlocks","round"],
  ["Brudak","mordor-orc","sharpener","sword","none","wispy white","none"],
  ["Krimpaz","snaga","drummer","hammer","cap","bald","none"],
  ["Thrakzul","uruk","patrol","sword","closed","lank","rectangular"],
  ["Grishuk","mordor-orc","brawler","axe","none","dreadlocks","none"],
  ["Zugnar","uruk","brawler","hook","none","bald","none"],
  ["Nargul","tracker","hauler","scimitar","none","topknot","none"]
];

export function generateOrcAppearance(seed:number,profile:Partial<OrcProfile>={}):OrcAppearance {
  const random=strikeRandom(seed,17);
  const pick=<const T>(items:readonly T[])=>items[Math.floor(random()*items.length)];
  const i=(seed>>>0)%ranks.length;
  const [,kindDefault,,weapon,helmet,hairStyle,shield]=ranks[i];
  const kind=profile.kind??kindDefault, big=kind==="uruk",small=kind==="tracker"||kind==="snaga";
  const build=big?"hulking":small?"wiry":pick(["stooped","hulking","wiry"]);
  return {
    kind,build,height:big?1.9+.2*random():small?1.35+.2*random():1.6+.25*random(),
    hunch:(big?.035:small||build==="stooped"?.105:.07)+.023*random(),
    armLength:.36+.048*random(),
    skinTone:[0x878b85,0x909777,0xc7c7b9,0x9b9969,0x979e63,0x758598][i%6],
    scar:pick(["cheek","crossed","brow"]),warPaint:big&&helmet==="none",
    brow:.8+.5*random(),eyeColor:pick([0xf6ba4c,0xcdd1ae,0xe47929]),
    nose:pick(["flat","broad","hooked"]),ears:pick(["ragged","pointed"]),tuskSize:7+11*random(),
    hairStyle,hairColor:hairStyle==="wispy white"?0xd3cfc4:pick([0x241e1b,0x38322f,0x595451]),
    armour:(["plate","lamellar","mixed","scale","chainmail"] as const)[i%5],
    armourTint:pick([0x696560,0x565961,0x766053,0x49494b]),
    pauldron:big?"spiked":small?"none":pick(["jagged","plain"]),
    furCollar:random()<.44,bracers:big||random()<.6,greaves:big||random()<.45,
    boots:pick(["wrapped","iron","hide"]),weapon,helmet,shield
  };
}
export const MORDOR_ORCS:readonly OrcProfile[]=ranks.map(([name,kind,role],seed)=>{
  const band=Math.floor(seed/4);
  return {id:"orc-"+seed,name,kind,role,seed,band,camp:camps[band],appearance:generateOrcAppearance(seed)};
});
export function isMordorOrc(idOrTemplate:string){
  return idOrTemplate===ORC_TEMPLATE_ID||MORDOR_ORCS.some(p=>idOrTemplate===p.id||idOrTemplate==="mordor-"+p.id);
}
