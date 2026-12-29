import { isShireBuilding, shirePosts } from "./shire.ts";
import {market} from "./market.ts";
import type { Vec3, WorldObject } from "./schema.ts";

export const BLAST_RADIUS = 4;
export const cottageYaw = [0.4,-0.5,2.4,-2.5,0.1];
export const framed = (o: WorldObject) => isShireBuilding(o.templateId) || o.templateId === "cabin" || o.templateId === "dock" || /^(lodge|booth)-/.test(o.templateId);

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
  // Undo the saved 3D rotation before the village model's authored yaw.
  const yaw = stall ? stall.yaw : village ? cottageYaw[Number(o.id.slice(13))] ?? 0 : 0;
  const dx = point.x-o.position.x, dy = point.y-o.position.y, dz = point.z-o.position.z;
  const tx = 2*(q.z*dy-q.y*dz), ty = 2*(q.x*dz-q.z*dx), tz = 2*(q.y*dx-q.x*dy);
  const u = dx+q.w*tx+q.z*ty-q.y*tz, v = dz+q.w*tz+q.y*tx-q.x*ty;
  const y = dy+q.w*ty+q.x*tz-q.z*tx;
  const x = u*Math.cos(yaw)-v*Math.sin(yaw);
  const z = v*Math.cos(yaw)+u*Math.sin(yaw);
  let mask = Number(o.props.brokenPosts ?? 0);
  const before = mask;
  const supports=isShireBuilding(o.templateId) ? shirePosts(o.templateId) : posts(o.templateId==="dock",village || o.templateId.startsWith("lodge-"),!!stall || o.templateId.startsWith("booth-"));
  for (const [i,p] of supports.entries()) {
    const dy = Math.max(0,Math.abs(y-p.y*o.scale.y)-p.height*o.scale.y/2);
    const distance = Math.hypot(x-p.x*o.scale.x,z-p.z*o.scale.z,dy);
    if (distance <= (area ? 3.45 : .38) && damage >= 9) mask |= 1<<i;
  }
  if (mask !== before) o.props.brokenPosts = mask;
  return {hit: mask !== before, collapse: unstable(mask)};
}
