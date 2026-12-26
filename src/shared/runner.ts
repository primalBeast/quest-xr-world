import type { Vec3 } from "./schema.ts";
import { PASSAGE_MARGIN, alienPose, ensureAlienBody, overlapsObstacle, stepAlien, type Obstacle } from "./alienAvoidance.ts";

export const runnerId="xmas-grey";
export const home={x:6,z:166.4};
export const onRoute=(p:Vec3)=>p.x===home.x && p.z===home.z;
export function resumeHome(groundY:number):Vec3 {
  return {x:home.x,y:groundY,z:home.z};
}

// Closed Catmull-Rom circuit through the market aisle and around the cottages.
const knots=[[0,8.4],[5,8.4],[9.9,10.05],[12.5,6.7],[13.8,1],[13,-5],[10,-10],
  [5,-13],[0,-14],[-6,-13],[-11,-9],[-13.5,-4],[-13.6,2],[-12.5,6.7],[-9.9,10.05],[-5,8.4]];
const path:{x:number;z:number;distance:number}[]=[];
let length=0;
for(let i=0;i<knots.length;i++){
  const [a,b,c,d]=[-1,0,1,2].map(k=>knots[(i+k+knots.length)%knots.length]);
  for(let j=0;j<12;j++){
    const t=j/12;
    const coord=(k:number)=>b[k]+.5*t*(c[k]-a[k]+t*(2*a[k]-5*b[k]+4*c[k]-d[k]+t*(3*(b[k]-c[k])+d[k]-a[k])));
    const x=6+coord(0),z=158+coord(1);
    const last=path.at(-1);
    if(last) length+=Math.hypot(x-last.x,z-last.z);
    path.push({x,z,distance:length});
  }
}
length+=Math.hypot(home.x-path.at(-1)!.x,home.z-path.at(-1)!.z);
path.push({...home,distance:length});
export function nearRunnerPath(x:number,z:number) {
  return path.some(p=>(x-p.x)**2+(z-p.z)**2<1.65**2);
}
export function runnerAt(seconds:number) {
  const distance=seconds*3.15%length;
  let lo=0,hi=path.length-1;
  while(hi-lo>1) {
    const mid=(hi+lo)>>1;
    if(path[mid].distance<=distance) lo=mid;
    else hi=mid;
  }
  const a=path[lo],b=path[hi],t=(distance-a.distance)/(b.distance-a.distance);
  return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
}

// Resolve transient patrol coordinates without overwriting the saved anchor.
export function alienRuns(object:{id:string;templateId?:string;position:Vec3}) {
  if (object.id===runnerId) return onRoute(object.position);
  return object.templateId==="village-grey";
}

export function alienPhase(id:string) {
  let hash=0;
  for (let i=0;i<id.length;i++) hash=(hash*33+id.charCodeAt(i))>>>0;
  return (hash%1000)/1000*18;
}

export function alienAt(object:{id:string;templateId?:string;position:Vec3},seconds:number) {
  if (object.id===runnerId) return runnerAt(seconds);
  const phase=alienPhase(object.id);
  const angle=seconds*0.55+phase;
  return {
    x:object.position.x+Math.cos(angle)*3.4,
    z:object.position.z+Math.sin(angle)*3.4,
  };
}

export function livePosition(object:{id:string;templateId?:string;position:Vec3},ground:(x:number,z:number)=>number) {
  if (!alienRuns(object)) return object.position;
  const pose=alienPose(object.id);
  const p=pose ?? (object.id===runnerId?runnerAt(Date.now()/1000):object.position);
  return {...p,y:ground(p.x,p.z)};
}

// Advance the patrol only after reaching a waypoint. A runner detouring around
// a house should never chase a clock-driven target through the next wall.
export function patrolAlien(object:{id:string;templateId?:string;position:Vec3},dt:number,obstacles:Obstacle[]){
  const {x,z}=object.position;
  const village=object.id===runnerId;
  const body=ensureAlienBody(object.id,x,z,0,x,z);
  if(body.patrolTime===undefined){
    body.patrolTime=0;
    body.pause=village?0:1.4;
  }
  if(body.pause>0){
    body.pause=Math.max(0,body.pause-dt);
    return body;
  }
  let goal=body.goal;
  if(!goal || Math.hypot(goal.x-body.x,goal.z-body.z)<.55 || body.stuck>.45){
    // A waypoint can be inside a stall or a newly built wall. Skip it
    // instead of running around to the far side and immediately turning back.
    for(let i=0;i<7;i++){
      body.patrolTime+=village?1.28:1.72;
      goal=alienAt(object,body.patrolTime);
      if(!overlapsObstacle(goal.x,goal.z,obstacles,body.id,PASSAGE_MARGIN))break;
    }
    if(!goal)return body;
    if(!body.goal)body.heading=Math.atan2(goal.x-body.x,goal.z-body.z);
    body.stuck=0;
  }
  return stepAlien(body,dt,body.heading,village?3.15:1.87,obstacles,goal);
}
