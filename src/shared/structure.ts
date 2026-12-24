import {market} from "./market.ts";
import type { Vec3, WorldObject } from "./schema.ts";

export const BLAST_RADIUS = 7;
export const cottageYaw = [0.4,-0.5,2.4,-2.5,0.1];
export const framed = (o: WorldObject) => o.templateId === "cabin" || o.templateId === "dock";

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

export function strikeFrame(o: WorldObject, point: Vec3, damage: number, area: boolean) {
  const village = o.id.startsWith("xmas-cottage-");
  const q = o.rotation;
  const stall=market.find(s=>s.id===o.id);
  const yaw = stall ? stall.yaw : village ? cottageYaw[Number(o.id.slice(13))] ?? 0 :
    Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.y*q.y+q.z*q.z));
  const dx = point.x-o.position.x, dz = point.z-o.position.z;
  const x = dx*Math.cos(yaw)-dz*Math.sin(yaw);
  const z = dz*Math.cos(yaw)+dx*Math.sin(yaw);
  let mask = Number(o.props.brokenPosts ?? 0);
  const before = mask;
  for (const [i,p] of posts(o.templateId==="dock",village,!!stall).entries()) {
    const dy = Math.max(0,Math.abs(point.y-o.position.y-p.y*o.scale.y)-p.height*o.scale.y/2);
    const distance = Math.hypot(x-p.x*o.scale.x,z-p.z*o.scale.z,dy);
    if (distance <= (area ? 3.45 : .38) && damage >= 9) mask |= 1<<i;
  }
  if (mask !== before) o.props.brokenPosts = mask;
  return {hit: mask !== before, collapse: unstable(mask)};
}
