import { millpond, SHIRE_X, SHIRE_Z, STREAM_Z } from "./shire.ts";

export type Point={x:number,z:number};
export type Height=(x:number,z:number)=>number;
const pond=millpond(),ring=pond.rings[0];
const west=Math.min(...ring.map(p=>p.x))-1,east=Math.max(...ring.map(p=>p.x))+1;
const north=Math.min(...ring.map(p=>p.z))-1,south=Math.max(...ring.map(p=>p.z))+1;
const clearance=pond.y+.25;

export function onDeck(x:number,z:number){
  return Math.abs(x)<=1.35 && Math.abs(z-STREAM_Z)<=8;
}

// The millpond polygon extends under the banks. Terrain, not the edge of
// that polygon, determines where the water is exposed. Reserve room for feet.
export function dry(x:number,z:number,height:Height,span:boolean){
  if(span && onDeck(x,z))return true;
  const wx=x+SHIRE_X,wz=z+SHIRE_Z;
  if(!(height(wx,wz)>clearance))return false;
  if(wx<west || wx>east || wz<north || wz>south)return true;
  const r=.6;
  return height(wx-r,wz)>clearance && height(wx+r,wz)>clearance &&
    height(wx,wz-r)>clearance && height(wx,wz+r)>clearance;
}

// Include the destination even on a single simulation step.
export function drySegment(a:Point,b:Point,height:Height,span:boolean){
  const dx=b.x-a.x,dz=b.z-a.z;
  const steps=Math.ceil(Math.hypot(dx,dz)/.25);
  for(let i=1;i<steps;i++){
    if(!dry(a.x+dx*i/steps,a.z+dz*i/steps,height,span))return false;
  }
  return dry(b.x,b.z,height,span);
}
