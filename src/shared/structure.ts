import { morgulSite, morgulPosts } from "./minasMorgul.ts";
import { osgiliathSite, osgiliathPosts } from "./osgiliath.ts";
import { cirithUngolSite, cirithPosts, tower } from "./cirithUngol.ts";
import { fangornSite } from "./fangorn.ts";
import { weathertopPosts, weathertopSite } from "./weathertop.ts";
import { breePosts, breeSite } from "./bree.ts";
import { ereborPosts, ereborSite } from "./erebor.ts";
import { minasTirithSite, minasTirithPosts } from "./minasTirith.ts";
import { rivendellSite, rivendellPosts } from "./rivendell.ts";
import { blackGateSite, blackGatePosts } from "./blackGate.ts";
import { baradDurPosts, baradDurSite } from "./baradDur.ts";
import { isengardPosts, isengardSite } from "./isengard.ts";
import { helmsPosts } from "./helmsDeep.ts";
import { fortressSite } from "./fortress.ts";
import { isShireBuilding, shirePosts } from "./shire.ts";
import {market} from "./market.ts";
import type { Vec3, WorldObject } from "./schema.ts";

export const BLAST_RADIUS = 4;
export const cottageYaw = [0.4,-0.5,2.4,-2.5,0.1];
export function framed(o:WorldObject){
  if(morgulSite(o.templateId,o.id) || osgiliathSite(o.templateId,o.id))return true;
  const cirith=cirithUngolSite(o.templateId,o.id);
  if(cirith)return cirith.id===tower;
  return (!!fortressSite(o.templateId) && !fangornSite(o.templateId)) || isShireBuilding(o.templateId) ||
    o.templateId==="cabin" || o.templateId==="dock" || /^(lodge|booth)-/.test(o.templateId);
}

export function posts(dock: boolean, village: boolean, stall=false) {
  const x = stall ? 1.46 : dock ? 1 : village ? 2.1 : 2.3;
  const z = stall ? .83 : dock ? 1.5 : village ? 1.7 : 1.8;
  const height = stall ? 2.22 : dock ? 1.3 : village ? 2.4 : 2.6;
  return [0,1,2,3].map(i=>({x:i&1 ? x : -x, z:i&2 ? z : -z, y:dock ? .2 : height/2, height}));
}

export function unstable(mask: number) {
  // A pair across a diagonal still brackets the centre of mass.
  return [3,12,5,10].some(edge=>(mask & edge)===edge);
}

function frameDistances(o:WorldObject,point:Vec3) {
  const village = o.id.startsWith("xmas-cottage-");
  const q = o.rotation;
  const stall=market.find(s=>s.id===o.id);
  // Undo the saved 3D rotation before the village model's authored yaw.
  const yaw = stall ? stall.yaw : village ? cottageYaw[Number(o.id.slice(13))] ?? 0 : 0;
  const dx = point.x-o.position.x, dy = point.y-o.position.y, dz = point.z-o.position.z;
  const tx = 2*(q.z*dy-q.y*dz), ty = 2*(q.x*dz-q.z*dx), tz = 2*(q.y*dx-q.x*dy);
  const u = dx+q.w*tx+q.z*ty-q.y*tz, v = dz+q.w*tz+q.y*tx-q.x*ty;
  const y = dy+q.w*ty+q.x*tz-q.z*tx;
  const x = u*Math.cos(yaw)-v*Math.sin(yaw);
  const z = v*Math.cos(yaw)+u*Math.sin(yaw);
  const cirith=cirithUngolSite(o.templateId,o.id);
  const supports:(Vec3 & {height:number;width?:number;depth?:number})[]=
    morgulSite(o.templateId,o.id) ? morgulPosts(o.id) :
    osgiliathSite(o.templateId,o.id) ? osgiliathPosts(o.id) :
    cirith ? (cirith.id===tower ? cirithPosts : []) :
    fangornSite(o.templateId) ? [] :
    weathertopSite(o.templateId) ? weathertopPosts() :
    breeSite(o.templateId) ? breePosts(o.templateId) :
    ereborSite(o.templateId) ? ereborPosts(o.templateId) :
    minasTirithSite(o.templateId) ? minasTirithPosts(o.templateId) :
    rivendellSite(o.templateId) ? rivendellPosts(o.templateId) :
    blackGateSite(o.templateId) ? blackGatePosts(o.templateId) :
    baradDurSite(o.templateId) ? baradDurPosts(o.templateId) :
    isengardSite(o.templateId) ? isengardPosts(o.templateId) :
    fortressSite(o.templateId) ? helmsPosts(o.templateId) :
    isShireBuilding(o.templateId) ? shirePosts(o.templateId) :
    posts(o.templateId==="dock",village || o.templateId.startsWith("lodge-"),!!stall || o.templateId.startsWith("booth-"));
  return supports.map(p=>{
    const dy = Math.max(0,Math.abs(y-p.y*o.scale.y)-p.height*o.scale.y/2);
    const dx=Math.max(0,Math.abs(x-p.x*o.scale.x)-(p.width??0)*o.scale.x/2);
    const dz=Math.max(0,Math.abs(z-p.z*o.scale.z)-(p.depth??0)*o.scale.z/2);
    return Math.hypot(dx,dz,dy);
  });
}

export function blastDistance(o:WorldObject,point:Vec3,distance:number){
  return fortressSite(o.templateId) ? Math.min(distance,...frameDistances(o,point)) : distance;
}

export function strikeFrame(o: WorldObject, point: Vec3, damage: number, area: boolean) {
  let mask = Number(o.props.brokenPosts ?? 0);
  const before = mask;
  const fortress=fortressSite(o.templateId);
  const distances=frameDistances(o,point);
  for(const [i,distance] of distances.entries()){
    if (distance <= (area ? 3.45 : .38) && damage >= (fortress ? 18 : 9)) mask |= 1<<i;
  }
  if (mask !== before) o.props.brokenPosts = mask;
  return {hit: mask !== before, collapse: fortress ? distances.filter((_,i)=>mask & (1<<i)).length>=3 : unstable(mask)};
}
