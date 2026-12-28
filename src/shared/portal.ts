import type { Vec3, WorldObject, WorldPresetId } from "./schema.ts";

export const destinations = {"starter-island":"Starter Island","object-mall":"Object Mall","middle-earth":"Middle-earth"} as const;
export type Destination = keyof typeof destinations;
export const portalId = "spawn-portal";

export function portalTarget(preset?:WorldPresetId):Destination | null {
  return preset==="starter-island" ? "object-mall" : preset==="object-mall" ? "starter-island" : null;
}

export function inApproach(x:number,z:number,gate:Vec3,radius=0) {
  // Distance to the path from spawn through the threshold and one metre beyond.
  const dx=x-gate.x,dz=z-gate.z;
  const along=Math.max(-3,Math.min(.75,(dx+dz)/2));
  return Math.hypot(dx-along,dz-along)<1.55+radius;
}

export function enteredDoor(p:Vec3,gate:Vec3) {
  const dx=p.x-gate.x,dz=p.z-gate.z;
  return Math.abs(dx-dz)*Math.SQRT1_2<1.08 && Math.abs(dx+dz)*Math.SQRT1_2<.48 &&
    p.y>=gate.y-.65 && p.y<gate.y+2.7;
}

function radius(o:WorldObject) {
  const id=o.templateId;
  const r=/^(cabin|dock|lodge-)/.test(id) ? 3.6 : /^(booth-|festival-fir)|tree/.test(id) ? 2.25 :
    id==="granite-rock" ? 1.35 : id==="custom_composite" ? 1.5 : .8;
  return r*Math.max(o.scale?.x??1,o.scale?.z??1);
}

// One-time placement migration. Keep each object's height relative to the
// surface, and only choose dry positions clear of other objects and the path.
export function clearApproach(objects:WorldObject[],gate:Vec3,ground:(x:number,z:number)=>number,water:number) {
  for (const o of objects) {
    const p=o.position, r=radius(o);
    if (!inApproach(p.x,p.z,gate,r) || p.y>gate.y+5 || o.props?.decor) continue;
    const lift=p.y-ground(p.x,p.z);
    search: for (let distance=r+2;distance<r+26;distance+=1.5) {
      for (let i=0;i<24;i++) {
        const a=(i%2 ? -1 : 1)*Math.ceil(i/2)*Math.PI/12;
        const x=gate.x+distance*Math.cos(a),z=gate.z+distance*Math.sin(a);
        const y=ground(x,z);
        if (y<=water+.4 || Math.abs(y-gate.y)>3 || inApproach(x,z,gate,r)) continue;
        if (objects.some(other=>other!==o && Math.hypot(x-other.position.x,z-other.position.z)<r+radius(other)+.35)) continue;
        o.position={x,y:y+lift,z};
        o.updatedAt=new Date().toISOString();
        break search;
      }
    }
  }
}

// Only grip poses cross the wire. The server supplies the actual object records.
export interface PortalGrip {
  id:string;
  offset:Vec3;
  rotation:WorldObject["rotation"];
}
