import { morgulSite } from "./minasMorgul.ts";
import { osgiliathSite } from "./osgiliath.ts";
import { cirithUngolSite } from "./cirithUngol.ts";
import { fangornSite } from "./fangorn.ts";
import { weathertopSite } from "./weathertop.ts";
import { breeSite } from "./bree.ts";
import { ereborSite } from "./erebor.ts";
import { minasTirithSite } from "./minasTirith.ts";
import { rivendellSite } from "./rivendell.ts";
import { blackGateSite } from "./blackGate.ts";
import { baradDurSite } from "./baradDur.ts";
import { helmsSite } from "./helmsDeep.ts";
import { isengardSite } from "./isengard.ts";

// Fixed assemblies share damage, targeting and terrain-following rules.
export function fortressSite(id:string,objectId?:string){
  const city=morgulSite(id,objectId) ?? osgiliathSite(id,objectId);
  if(city)return city;
  return helmsSite(id) ?? isengardSite(id) ?? baradDurSite(id) ?? blackGateSite(id) ?? rivendellSite(id) ?? minasTirithSite(id) ?? ereborSite(id) ?? breeSite(id) ?? weathertopSite(id) ?? fangornSite(id) ?? cirithUngolSite(id,objectId);
}
