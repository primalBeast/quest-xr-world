import type { Vec3 } from "./schema.ts";
import { CHRISTMAS_ISLAND } from "./terrain.ts";
import { PASSAGE_MARGIN, alienPose, ensureAlienBody, overlapsObstacle, stepAlien, type AlienBody, type Obstacle } from "./alienAvoidance.ts";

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

export function livePosition(object:{id:string;templateId?:string;position:Vec3},ground:(x:number,z:number)=>number) {
  if (!alienRuns(object)) return object.position;
  const pose=alienPose(object.id);
  const p=pose ?? (object.id===runnerId?runnerAt(Date.now()/1000):object.position);
  return {...p,y:ground(p.x,p.z)};
}

type Elevation = (x:number,z:number)=>number; // metres above the local waterline
const shore=.32;

function onChristmasIsland(x:number,z:number){
  return Math.hypot(x-CHRISTMAS_ISLAND.x,z-CHRISTMAS_ISLAND.z)<CHRISTMAS_ISLAND.radius+2;
}

// Uniform samples over the island disk, so the interior is as likely as the rim.
function islandRoam(body:AlienBody,obstacles:Obstacle[],height:Elevation,random:()=>number){
  for(let i=0;i<28;i++){
    const radius=Math.sqrt(random())*(CHRISTMAS_ISLAND.radius-4);
    const angle=random()*Math.PI*2;
    const x=CHRISTMAS_ISLAND.x+Math.cos(angle)*radius;
    const z=CHRISTMAS_ISLAND.z+Math.sin(angle)*radius;
    if(height(x,z)<shore)continue;
    if(overlapsObstacle(x,z,obstacles,body.id,PASSAGE_MARGIN))continue;
    return {x,z};
  }
  return undefined;
}

// Prefer a sustained forward run with an occasional broader turn. Score
// destinations only when starting a leg, never roll a new heading per frame.
function destination(body:AlienBody,obstacles:Obstacle[],height:Elevation,random:()=>number){
  const memory=body.exploration!;
  let best, bestScore=-Infinity;
  const bend=(random()-.5)*1.9;
  const initial=height(body.x,body.z);
  const escaping=body.stuck>.45 || memory.elapsed>7;
  const roam=memory.roam;
  const before=roam?Math.hypot(roam.x-body.x,roam.z-body.z):0;
  for(let i=0;i<16;i++){
    const offset=(i%2===0?1:-1)*Math.ceil(i/2)*Math.PI/8;
    const angle=body.heading+bend+offset;
    const distance=i<12?5+random()*4:2+random()*2;
    const dx=Math.sin(angle),dz=Math.cos(angle);
    const x=body.x+distance*dx,z=body.z+distance*dz;
    if(overlapsObstacle(x,z,obstacles,body.id,PASSAGE_MARGIN))continue;
    // Check the whole leg, including narrow channels and steep banks.
    let previous=initial,valid=true,climb=0;
    const samples=Math.ceil(distance/.6);
    for(let j=1;j<=samples;j++){
      const t=distance*j/samples;
      const h=height(body.x+t*dx,body.z+t*dz);
      if(h<shore && h<=previous){valid=false;break;}
      climb+=Math.abs(h-previous);
      previous=h;
    }
    if(!valid)continue;
    let novelty=9;
    for(const p of memory.recent)novelty=Math.min(novelty,Math.hypot(x-p.x,z-p.z));
    const toward=roam?before-Math.hypot(roam.x-x,roam.z-z):0;
    const score=novelty*.22+Math.cos(offset)*(escaping?-.35:roam?.35:1.6)+random()*.7
      +toward*.85-0.25*climb/distance;
    if(score>bestScore){bestScore=score;best={x,z};}
  }
  return best;
}

export function patrolAlien(object:{id:string;templateId?:string;position:Vec3},dt:number,
  obstacles:Obstacle[],height:Elevation=()=>5,random:()=>number=Math.random){
  const {x,z}=object.position;
  const village=object.id===runnerId;
  const body=ensureAlienBody(object.id,x,z,0,x,z);
  if(!body.exploration){
    body.exploration={recent:[],cruise:0,elapsed:0,stride:0};
    body.pause=village?0:1.4;
    body.heading=random()*Math.PI*2;
  }
  if(body.pause>0){
    body.pause=Math.max(0,body.pause-dt);
    return body;
  }
  const memory=body.exploration;
  memory.elapsed+=dt;
  if(onChristmasIsland(body.x,body.z)){
    const roam=memory.roam;
    if(!roam || Math.hypot(roam.x-body.x,roam.z-body.z)<1.4 || body.stuck>.45 || memory.elapsed>9){
      memory.roam=islandRoam(body,obstacles,height,random);
    }
  }else memory.roam=undefined;
  let goal=body.goal;
  if(!goal || Math.hypot(goal.x-body.x,goal.z-body.z)<.55 || body.stuck>.45 || memory.elapsed>7){
    goal=destination(body,obstacles,height,random);
    if(!goal){
      body.pause=.4;
      body.speed=0;
      return body;
    }
    if(!body.goal)body.heading=Math.atan2(goal.x-body.x,goal.z-body.z);
    memory.recent.push({x:body.x,z:body.z});
    if(memory.recent.length>10)memory.recent.shift();
    memory.elapsed=0;
    memory.cruise=(village?3.15:2.55)*(.89+random()*.22);
    body.stuck=0;
  }
  // A route around a building can diverge from the tested leg. Check the
  // actual step against raw terrain before committing it.
  const ox=body.x,oz=body.z;
  const level=height(ox,oz);
  const ahead=height(ox+Math.sin(body.heading)*.6,oz+Math.cos(body.heading)*.6);
  const pace=memory.cruise/Math.hypot(1,(ahead-level)/.6);
  stepAlien(body,dt,body.heading,pace,obstacles,goal,(nx,nz)=>{
    const h=height(nx,nz);
    return h>=shore || (level<shore && h>level);
  });
  memory.stride+=Math.hypot(body.x-ox,body.z-oz)/3.15;
  return body;
}
