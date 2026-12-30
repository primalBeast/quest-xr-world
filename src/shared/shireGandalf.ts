import type { AssetTemplate } from "./schema.ts";
import { bag, bridge, inn, scenerySites, walks } from "./shire.ts";
import { dry, drySegment, onDeck, type Height, type Point } from "./shireFooting.ts";

export const GANDALF_TEMPLATE_ID="shire-gandalf";
export const GANDALF_ID="shire-gandalf-grey";
export const GANDALF_NAME="Gandalf the Grey";
export const GANDALF_HEIGHT=1.88; // metres without hat
export const gandalfTemplate:AssetTemplate={
  id:GANDALF_TEMPLATE_ID,name:GANDALF_NAME,category:"prop",version:1,
  color:"#575960",roughness:.94,metalness:0,interactive:true,movable:true,
  lod:[15,45,120].map((maxDistance,level)=>({level,maxDistance,primitive:"sphere"}))
};
export function isShireGandalf(idOrTemplate:string){
  return idOrTemplate===GANDALF_TEMPLATE_ID || idOrTemplate===GANDALF_ID;
}

const tree=scenerySites.find(s=>s.kind==="party-tree")!;
// Approach points in Shire-local metres. Stand clear of the trunk and seats.
export const gandalfPlaces={
  bagEnd:{x:bag.x,z:bag.z-8},
  partyTree:{x:tree.x+3,z:tree.z-2},
  greenDragon:{x:inn.x,z:inn.z+7},
  millpondBank:{x:27,z:-42},
  bridge:{x:bridge.x,z:bridge.z},
  benches:scenerySites.filter(s=>s.kind==="bench").map(s=>({
    id:s.id,x:s.x+1.25*Math.sin(s.yaw),z:s.z+1.25*Math.cos(s.yaw)
  })),
  lanes:walks.map(line=>line.map(([x,z])=>({x,z})))
};

// Stay inside the unblended part of shireHeight. Height takes WORLD coordinates.
// Pass the live bridge state explicitly, including after damage or removal.
function inside(x:number,z:number){
  return Math.abs(x)<=100 && z>=-88 && z<=61;
}
export function isGandalfWalkable(x:number,z:number,height:Height,span:boolean){
  return inside(x,z) && dry(x,z,height,span && onDeck(x,z));
}
export function gandalfWalkableSegment(a:Point,b:Point,height:Height,span:boolean){
  return isGandalfWalkable(a.x,a.z,height,span) && inside(b.x,b.z) && drySegment(a,b,height,span);
}
