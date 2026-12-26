import type { Vec3 } from "../shared/schema.ts";

export function placementAt(point: Vec3, snap: boolean, ground: (x:number,z:number)=>number) {
  if (!snap) return {...point};
  const x=Math.round(point.x), z=Math.round(point.z);
  return {x,y:ground(x,z),z};
}

// Used outside loaded terrain meshes. Refine the first crossing along the ray.
export function groundCrossing(ox:number,oy:number,oz:number,dx:number,dy:number,dz:number,
  ground:(x:number,z:number)=>number) {
  const above=(t:number)=>oy+dy*t>ground(ox+dx*t,oz+dz*t);
  for(let i=1;i<=48;i++){
    let hi=i*.45;
    if(above(hi))continue;
    let lo=(i-1)*.45;
    for(let k=0;k<12;k++){
      const mid=(lo+hi)*.5;
      if(above(mid))lo=mid;else hi=mid;
    }
    const x=ox+dx*hi,z=oz+dz*hi;
    return {x,y:ground(x,z),z,distance:hi};
  }
  return null;
}
