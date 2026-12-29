import type { AssetTemplate } from "./schema.ts";
import { bag, holes, inn, mill, scenerySites, walks } from "./shire.ts";

export const HOBBIT_TEMPLATE_ID = "shire-hobbit";
export const hobbitTemplate: AssetTemplate = {
  id:HOBBIT_TEMPLATE_ID, name:"Shire Hobbit", category:"prop", version:1,
  color:"#77502e", roughness:.87, metalness:0, interactive:true, movable:true,
  lod:[15,45,120].map((maxDistance,level)=>({level,maxDistance,primitive:"sphere"}))
};

export type HobbitRole = "gardener" | "wanderer" | "bench-smoker" | "inn-regular" | "villager";
export type HobbitProp = "none" | "pipe" | "basket" | "stick" | "trowel" | "hoe" | "watering-can" | "wheelbarrow";
type Sex = "male" | "female";
type Age = "young" | "adult" | "middle" | "elder";
interface Routine {
  role:HobbitRole;
  homeId:string;
  gardenSiteId?:string;
  favoriteSpot:{x:number;z:number};
}
export interface HobbitAppearance extends Routine {
  height:number; belly:number; shoulderWidth:number; age:Age; sex:Sex;
  skinTone:number; cheekRosiness:number; faceWidth:number; noseSize:number;
  hairColor:number; hairStyle:"mop"|"tousled"|"parted"|"pinned"|"receding"; sideburns:boolean;
  shirtColor:number; waistcoatColor:number; waistcoatPattern:"solid"|"tweed"|"herringbone"|"plaid";
  bottomColor:number; hasJacket:boolean; jacketColor:number; hasBraces:boolean;
  hasApron:boolean; apronColor:number; hasShawl:boolean; shawlColor:number;
  hat:"none"|"straw"|"cap"|"bonnet"; prop:HobbitProp;
}
export interface HobbitProfile extends Routine {
  id:string; seed:number; name:string; sex:Sex; age:Age; appearance:HobbitAppearance;
}

const homes=[...holes,bag,mill,inn];
const beds=scenerySites.filter(s=>s.kind==="vegetables" || s.kind==="flowers");
const benches=scenerySites.filter(s=>s.kind==="bench");
const lanes=walks.flat();
const tools:HobbitProp[]=["trowel","hoe","watering-can","wheelbarrow","basket"];

export function generateHobbitAppearance(seed:number, profile:Partial<HobbitProfile>={}):HobbitAppearance {
  let state=seed>>>0;
  function random(){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296;
  }
  // Discard the correlated high bits of the first few samples for adjacent seeds.
  random();random();random();
  const pick=<T>(items:readonly T[])=>items[Math.floor(random()*items.length)];
  const sex=profile.sex??pick(["female","male"] as const);
  const age=profile.age??pick(["young","adult","middle","elder"] as const);
  const female=sex==="female", elder=age==="elder";
  const role=profile.role??"villager";
  const homeId=profile.homeId??pick(homes).id;
  const garden=role==="gardener" ? beds.find(b=>b.id===profile.gardenSiteId)
    ?? beds.find(b=>b.id===homeId+"-vegetables-left") ?? pick(beds) : undefined;
  const [x,z]=pick(lanes);
  const spot=garden??(role==="bench-smoker"?pick(benches):role==="inn-regular"?{x:inn.x,z:inn.z+6}:{x,z});
  const hasJacket=!female && random()<.3;
  return {
    role, homeId, gardenSiteId:garden?.id, favoriteSpot:profile.favoriteSpot??{x:spot.x,z:spot.z},
    sex, age, height:.92+.26*random(), belly:({young:0,adult:.16,middle:.4,elder:.54})[age]+random()*.46,
    shoulderWidth:(female?.235:.253)+random()*.043,
    skinTone:pick([0xf4c5a2,0xefaf94,0xd99272,0xc58358,0xd69e72]),
    cheekRosiness:.22+random()*.45, faceWidth:.91+.19*random(), noseSize:.8+.48*random(),
    hairColor:elder?pick([0x867b70,0xbfb9ae]):pick([0x57321e,0x783e22,0x332019,0xc79656,0x8b3920,0xb95d29]),
    hairStyle:elder&&!female?"receding":female&&random()<.54?"pinned":pick(["mop","tousled","parted"] as const),
    sideburns:!female&&random()<.55,
    shirtColor:pick([0xffefd3,0xe1d5b9,0xded9c7,0xc8cfbf]),
    waistcoatColor:pick([0x205239,0xb07826,0x712638,0xa54b26,0x697039,0x72492f]),
    waistcoatPattern:pick(["solid","tweed","herringbone","plaid"] as const),
    bottomColor:pick(female?[0x435961,0x864738,0x4e633c,0x71394a]:[0x51372b,0x433f32,0x705139,0x393530]),
    hasJacket,jacketColor:pick([0x523729,0x71634b,0x444c39]),hasBraces:!female&&!hasJacket&&random()<.32,
    hasApron:female&&random()<.65,apronColor:pick([0xf7e6bf,0xd8cdb9,0xbcbca7]),
    hasShawl:female&&random()<.45,shawlColor:pick([0x8f4236,0x646d54,0xa67a4a]),
    hat:role==="gardener"&&seed%3===1?"straw":random()<.66?"none":role==="gardener"?"straw":female?"bonnet":"cap",
    prop:role==="gardener"?tools[(seed>>>0)%tools.length]:role==="bench-smoker"?"pipe":
      role==="wanderer"?"stick":female&&random()<.5?"basket":"none"
  };
}

// Array order fixes both the persistent identity and the appearance seed.
const residents:[string,Sex,Age,HobbitRole][]=[
  ["Milo Bolger","male","adult","gardener"],
  ["Daisy Took","female","young","gardener"],
  ["Melilot Brandybuck","female","middle","gardener"],
  ["Wilcome Proudfoot","male","middle","gardener"],
  ["Marigold Gamgee","female","elder","gardener"],
  ["Otho Sackville","male","elder","bench-smoker"],
  ["Hamfast Cotton","male","middle","inn-regular"],
  ["Primrose Boffin","female","young","wanderer"],
  ["Fosco Burrows","male","adult","villager"],
  ["Ruby Goodbody","female","adult","inn-regular"],
  ["Hob Hornblower","male","elder","bench-smoker"],
  ["Pansy Chubb","female","middle","villager"],
  ["Doderic Bracegirdle","male","young","wanderer"],
  ["Berylla Mugwort","female","elder","villager"],
  ["Tom Hayward","male","adult","inn-regular"],
  ["Hilda Gardner","female","adult","gardener"],
  ["Rollo Rumble","male","young","gardener"],
  ["Lily Sandyman","female","young","villager"],
  ["Tobold Whitfoot","male","elder","bench-smoker"],
  ["Hugo Roper","male","middle","wanderer"],
  ["Celandine Banks","female","middle","inn-regular"],
  ["Nob Brockhouse","male","adult","wanderer"],
  ["Myrtle Grubb","female","elder","bench-smoker"],
  ["Bingo Twofoot","male","young","inn-regular"],
  ["Pearl Goodchild","female","adult","villager"],
  ["Fennel Smallburrow","female","young","wanderer"]
];
export const SHIRE_HOBBITS:readonly HobbitProfile[]=residents.map(([name,sex,age,role],seed)=>{
  const homeId=homes[seed%homes.length].id;
  const gardenSiteId=role==="gardener"&&seed>=15?homeId+"-flowers-right":undefined;
  const identity={id:"hobbit-"+seed,seed,name,sex,age,role,homeId,gardenSiteId};
  const appearance=generateHobbitAppearance(seed,identity);
  return {...identity,appearance,gardenSiteId:appearance.gardenSiteId,favoriteSpot:appearance.favoriteSpot};
});
export function isShireHobbit(idOrTemplate:string):boolean {
  return idOrTemplate===HOBBIT_TEMPLATE_ID || /^(?:shire-)?hobbit-(?:[0-9]|1[0-9]|2[0-5])$/.test(idOrTemplate);
}

// Local starting places are saved once. Daily walks never rewrite the anchors.
const seats=scenerySites.filter(s=>s.kind==="bench" && (s.id.startsWith("shire-bag-") ||
  (s.x===-9 && (s.z===-10 || s.z===-74)) || s.x===-2));
const walkers=[[6,-17],[-6,-28],[-30,18],[35,-12],[6,7],[14,-42],[-37,-15],[30,22],[6,43],[0,-43]];
// Facing pairs on the open paving, leaving the bench, posts and cargo clear.
const pairs=[
  [-3.65,-73.25],[-6.25,-75],[-6.25,-73.35],[-3.65,-75],
  [-8.95,-75.35],[-12.35,-74.65],[-14.95,-74.65],[-12.35,-76.4]
];
export function courtyard(i:number){
  const [x,z]=pairs[Math.floor(i/2)];
  return {x:x-(i%2)*1.25,z,yaw:i%2?Math.PI/2:-Math.PI/2};
}
export function daytimeSpot(p:HobbitProfile):{x:number,z:number,yaw:number,seatId?:string,bedYaw?:number,flowers?:boolean}{
  const ordinal=SHIRE_HOBBITS.filter(q=>q.seed<p.seed && (p.role==="wanderer" || p.role==="villager"
    ? q.role==="wanderer" || q.role==="villager" : q.role===p.role)).length;
  if(p.role==="bench-smoker"){
    const seat=seats[ordinal];
    return {x:seat.x,z:seat.z,yaw:seat.yaw,seatId:seat.id};
  }
  if(p.role==="gardener"){
    const bed=scenerySites.find(s=>s.id===p.gardenSiteId)!;
    // +Z faces the lane. The timber rail ends at .91 m. Flowers extend
    // to .66 m, but a picket fence at 1.5 m leaves only the path end open.
    const flowers=bed.kind==="flowers",side=flowers?-2.11:0;
    // Reserve the animated reach of the hoe plus room for arrival and sway.
    const out=flowers?.92:.91+.78*p.appearance.height+.055;
    const nx=Math.sin(bed.yaw),nz=Math.cos(bed.yaw);
    return {x:bed.x+side*nz+out*nx,z:bed.z-side*nx+out*nz,
      yaw:bed.yaw+(flowers?2.05:Math.PI),bedYaw:bed.yaw,flowers};
  }
  if(p.role==="inn-regular"){
    return courtyard(ordinal);
  }
  const [x,z]=walkers[ordinal];
  return {x,z,yaw:0};
}
