import { expect,it,vi } from "vitest";
import * as T from "three";
import { greyAlien,runGrey,restGrey } from "../src/client/greyAlien.ts";
import { SpatialAudio } from "../src/client/audio.ts";
import { TorchModel } from "../src/client/torch.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import {collectObstacles,dropAlienBody,overlapsObstacle} from "../src/shared/alienAvoidance.ts";
import { patrolAlien,runnerAt,runnerId,onRoute,nearRunnerPath } from "../src/shared/runner.ts";

it("adds one runner to legacy saves and respects a new placement",()=>{
  const db=openSqlite(":memory:");
  try {
    const world=openWorld(db), old=world.getState();
    old.objects=old.objects.filter(o=>o.id!==runnerId);
    old.templates=old.templates.filter(o=>o.id!=="village-grey");
    world.restoreFromState(old);
    expect(onRoute(world.objects.get(runnerId)!.position)).toBe(true);
    const saved=world.getState();
    const moved={x:21,y:4,z:38};
    saved.objects.find(o=>o.id===runnerId)!.position=moved;
    world.restoreFromState(saved);
    const actors=world.getState().objects.filter(o=>o.id===runnerId);
    expect(actors).toHaveLength(1);
    expect(actors[0].position).toEqual(moved);
    expect(onRoute(moved)).toBe(false);
  } finally { db.close(); }
});

it("keeps a continuous run cycle on village terrain across origin shifts",()=>{
  const runner=greyAlien();
  for(let i=0;i<300;i++){
    const t=i/10,p=runnerAt(t),q=runnerAt(t+.1);
    expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeCloseTo(.315,2);
    expect(nearRunnerPath(p.x,p.z)).toBe(true);
    runGrey(runner,t,10,150,(x,z)=>x+z);
    expect(runner.position.toArray()).toEqual([p.x-10,p.x+p.z,p.z-150]);
    runner.updateMatrixWorld();
    expect(runner.getObjectByName("foot1")!.matrixWorld.elements.every(Number.isFinite)).toBe(true);
  }
  restGrey(runner);
  expect(runner.getObjectByName("knee1")!.rotation.x).toBeCloseTo(0);
});

it("keeps a flame upright with independent animation and a moving light per hand",()=>{
  const hand=new T.Group(),torch=new TorchModel(),other=new TorchModel();
  hand.add(torch);
  hand.rotation.set(.64,.42,1.3);
  torch.animate(.016,500,false);
  expect(torch.flame.getWorldQuaternion(new T.Quaternion()).angleTo(new T.Quaternion())).toBeCloseTo(0);
  expect(torch.flame.material.uniforms.seconds.value).toBe(.5);
  expect(other.flame.material.uniforms.seconds.value).toBe(0);
  expect(torch.light.intensity).toBeGreaterThan(8);
  const before=torch.light.getWorldPosition(new T.Vector3());
  hand.position.x+=2;
  expect(torch.light.getWorldPosition(new T.Vector3()).x-before.x).toBeCloseTo(2);
});

it("reuses a spatial loop and stops it on removal, mute or distance",()=>{
  const audio=new SpatialAudio();
  const node={connect:vi.fn().mockReturnThis(),start:vi.fn(),stop:vi.fn(),playbackRate:{},
    positionX:{value:0},positionY:{},positionZ:{},gain:{setTargetAtTime:vi.fn()}};
  Object.assign(audio,{clips:new Map([["crackle",{duration:11}]]),master:node,
    ctx:{currentTime:0,createBufferSource:()=>node,createPanner:()=>node,createGain:()=>node}});
  const p={x:6,y:2,z:160};
  audio.fire(0,p,3);
  audio.fire(0,{...p,x:8},5);
  expect(node.start).toHaveBeenCalledTimes(1);
  expect(node.positionX.value).toBe(8);
  audio.fire(0,null,0);
  audio.fire(1,p,8);
  audio.fire(1,p,23);
  audio.fire(4,p,.5,true);
  audio.setMuted(true);
  audio.fire(4,p,.5,true);
  expect(node.stop).toHaveBeenCalledTimes(3);
});

it("resolves blast damage at the running alien rather than its save anchor",()=>{
  const db=openSqlite(":memory:");
  try {
    const world=openWorld(db),actor=world.objects.get(runnerId)!;
    vi.spyOn(Date,"now").mockReturnValue(12000);
    expect(world.explode(actor.position).hit).not.toContain(runnerId);
    expect(world.explode({...runnerAt(12),y:actor.position.y}).hit).toContain(runnerId);
  } finally { vi.restoreAllMocks(); db.close(); }
});

it("limits either torch to the first surface, ignores idle contact and follows a sweep",()=>{
  const torch=new TorchModel();
  for(let i=0;i<30;i++) expect(torch.extend(.01,false,.3,"near")).toBeFalsy();
  torch.startThrust();
  for(let i=0;i<30;i++) expect(torch.extend(.01,true,1.5,"far")).toBeFalsy();
  expect(torch.extend(.01,true,.5,null)).toBeFalsy();
  expect(torch.extend(.01,true,.9,"wood")).toBe(true);
  expect(torch.extend(.01,true,.9,"wood")).toBeFalsy();
  expect(torch.extend(.01,true,.9,"rock")).toBe(true);
  torch.reset();
  expect(torch.extend(.01,true,.4,"rock")).toBeFalsy();
});

it("burns every material after contact and cancels pending damage on repair",()=>{
  const db=openSqlite(":memory:");
  try {
    const world=openWorld(db);
    const clock=vi.spyOn(Date,"now").mockReturnValue(10000);
    const ids=["xmas-tree","xmas-cottage-0","veg:rock:2.0,3.0","veg:pine:2.0,4.0"];
    for (const id of ids) {
      const hit=world.applyForce(id,{kind:"torch",force:24,point:{x:2,y:4,z:3}});
      expect(hit.body.burning).toBe(true);
      expect(hit.body.hp).toBe(Math.max(1,hit.body.maxHp-1));
      expect(world.applyForce(id,{kind:"burnout",force:20}).destroyed).toBe(false);
    }
    clock.mockReturnValue(14001);
    for (const id of ids) expect(world.applyForce(id,{kind:"burnout",force:20}).destroyed).toBe(true);
    world.restoreDestroyedObjects();
    expect(world.applyForce(ids[0],{kind:"burnout",force:20}).destroyed).toBe(false);
    expect(world.objects.get(ids[0])!.props.torchUntil).toBeUndefined();
  } finally { vi.restoreAllMocks(); db.close(); }
});

it("uses the terrain under the player to label the VR title bar",async()=>{
  const {locationName}=await import("../src/shared/terrain.ts");
  const {defaultBiomeRules}=await import("../src/shared/schema.ts");
  const rules=defaultBiomeRules();
  expect(locationName(0,0,rules,10)).toBe("Starter Island");
  expect(locationName(6,158,rules,6)).toBe("Christmas Island");
  expect(locationName(6,119,rules,-4)).toBe("Open Water");
  expect(locationName(6,158,{...rules,preset:"alpine-valley"},12)).toBe("Alpine Valley");
});

it("keeps a visitor's torch damage local through reload and burnout",async()=>{
  const {LocalPhysics}=await import("../src/client/localPhysics.ts");
  const db=openSqlite(":memory:"),storage=new Map<string,string>();
  vi.stubGlobal("sessionStorage",{getItem:storage.get.bind(storage),setItem:storage.set.bind(storage)});
  try {
    const shared=openWorld(db).getState(),id="veg:pine:4.0,3.0";
    const local=new LocalPhysics(),clock=vi.spyOn(Date,"now").mockReturnValue(2000);
    local.hit(local.merge(shared),id,{kind:"torch",force:24,point:{x:4,y:6,z:3}},()=>5);
    const loaded=new LocalPhysics(),world=loaded.merge(shared);
    expect(loaded.ownsBurn(id)).toBe(true);
    expect(world.objects.find(o=>o.id===id)?.props.torchOffset).toEqual({x:0,y:1,z:0});
    clock.mockReturnValue(6100);
    expect(loaded.hit(world,id,{kind:"burnout",force:20})?.destroyed).toBe(true);
    expect(shared.objects.some(o=>o.id===id)).toBe(false);
  } finally { vi.restoreAllMocks(); vi.unstubAllGlobals(); db.close(); }
});

function seeded(seed:number){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

it.each([
  [runnerId,6,166.4],
  ["copy",6,166.4],
  ["mountain",0,0],
  ["cafe",112,138],
] as const)("lets %s explore dry terrain without clipping or bouncing",(id,x,z)=>{
  const db=openSqlite(":memory:");
  try {
    const {objects,biomeRules}=openWorld(db).getState();
    const terrain=new Map();
    const height=(x:number,z:number)=>sampleHeight(x,z,biomeRules,terrain)-biomeRules.waterLevel;
    const runner={id,position:{x,y:height(x,z)+biomeRules.waterLevel,z}};
    const obstacles=collectObstacles(objects.filter(o=>o.id!==runnerId));
    const sides=new Set<string>(),visited=new Set<string>();
    const random=seeded(1);
    let collisions=0,furthest=0,lowest=Infinity;
    for(let frame=0;frame<3600;frame++){
      const body=patrolAlien(runner,1/60,obstacles,height,random);
      if(body.bounce || overlapsObstacle(body.x,body.z,obstacles))collisions++;
      lowest=Math.min(lowest,height(body.x,body.z));
      furthest=Math.max(furthest,Math.hypot(body.x-x,body.z-z));
      visited.add(Math.round(body.x/5)+","+Math.round(body.z/5));
      if(body.x<-5)sides.add("west");
      if(body.x>17)sides.add("east");
      if(body.z<147)sides.add("north");
      if(body.z>166)sides.add("south");
    }
    expect(collisions).toBe(0);
    expect(lowest).toBeGreaterThan(0);
    expect(furthest).toBeGreaterThan(20);
    expect(visited.size).toBeGreaterThan(15);
    if(id===runnerId)expect(sides.size).toBe(4);
    expect(runner.position).toMatchObject({x,z});
  } finally {dropAlienBody(id);db.close();}
});

it("varies the route from the same placement without crossing a channel",()=>{
  const runner={id:"channel",position:{x:0,y:2,z:0}};
  const height=(x:number,z:number)=>x>4 && x<6 || Math.hypot(x,z)>20 ? -1 : 2;
  function trace(seed:number){
    const random=seeded(seed),points=[];
    let furthestX=-Infinity;
    for(let i=0;i<1200;i++){
      const body=patrolAlien(runner,1/30,[],height,random);
      furthestX=Math.max(furthestX,body.x);
      if(i%90===0)points.push([body.x,body.z]);
    }
    dropAlienBody(runner.id);
    expect(furthestX).toBeLessThanOrEqual(4);
    return points;
  }
  expect(trace(1)).not.toEqual(trace(54321));
});
