import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { HeightGrid, installIsland, loadIsland } from "../src/shared/heightmap.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { framed, strikeFrame } from "../src/shared/structure.ts";
import { dryTeleport, teleportDestinations, teleportPoseFor } from "../src/shared/teleport.ts";
import { ensureChunkDelta, sampleHeight, worldToChunk } from "../src/shared/terrain.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";
import { flights, pathLength, pathPoint, ramparts, steps, summit, tread, weathertopLod,
  weathertopPosts, weathertopSites } from "../src/shared/weathertop.ts";
import { seedWeathertop } from "../src/shared/weathertopSeed.ts";

let grid:HeightGrid,raw:HeightGrid,state:WorldState;
const {id}=weathertopSites[0];
beforeAll(async()=>{
  const data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  grid=data.grid;
  raw=new HeightGrid(grid.width,grid.height,grid.samples,grid.size,grid.min,grid.max,grid.sea);
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const ground=(x:number,z:number)=>grid.elevation(x+summit.x,z+summit.z);
const blocked=(x:number,z:number,y=ground(x,z))=>blockedAtFortress(x+summit.x,y,z+summit.z,state.objects);
const floor=(x:number,z:number,last:number)=>supportHeight(x+summit.x,z+summit.z,last,ground(x,z),0,state.objects);

it("adds one dry north-facing arrival without displacing existing destinations",()=>{
  expect(seedWeathertop(state)).toBe(false);
  const names=teleportDestinations(state).map(d=>d.name);
  expect(names).toEqual(expect.arrayContaining(["Bree","Prancing Pony","Erebor Front Gate","Rivendell","Weathertop"]));
  expect(names.filter(n=>n==="Weathertop")).toHaveLength(1);
  const p=teleportPoseFor(state,"weathertop");
  expect(p).toMatchObject({x:-3970,z:-2482,name:"Weathertop"});
  expect(p.y).toBeCloseTo(86.08);
  expect(p.yaw).toBeCloseTo(0);
  expect(dryTeleport(p,state)).toBe(true);
  expect(floor(0,8,p.y)).toBeCloseTo(p.y-.08);
  expect(blocked(0,8)).toBe(false);
});

it("grades a flat crown and isolated flanks before applying player edits",()=>{
  for(let i=0;i<24;i++){
    const x=Math.cos(i),z=Math.sin(i);
    for(const r of [0,14,26.99])expect(ground(x*r,z*r)).toBeCloseTo(86);
    expect(ground(x*65,z*65)).toBeGreaterThan(33);
    expect(ground(x*121,z*121)).toBeCloseTo(raw.elevation(summit.x+x*121,summit.z+z*121),-1);
    expect(ground(x*131,z*131)).toEqual(raw.elevation(summit.x+x*131,summit.z+z*131));
  }
  for(let x=-150;x<=150;x+=3)expect(ground(x,135)).toEqual(raw.elevation(summit.x+x,-2355));
  const {x,z}=summit,{chunkX,chunkZ}=worldToChunk(x,z),edits=new Map();
  ensureChunkDelta(edits,chunkX,chunkZ).heights!.fill(.7);
  expect(sampleHeight(x,z,state.biomeRules,edits)).toBeCloseTo(86.7);
  const n=grid.normal(x-58,z,new T.Vector3());
  expect(n.x/n.y).toBeCloseTo(ground(-58.5,0)-ground(-57.5,0));
});

it("walks both verges and the centreline up all three flights into the open court",()=>{
  expect(pathPoint(0)).toMatchObject({x:0,z:115,y:17});
  expect(pathLength).toBeGreaterThan(350);
  expect(pathLength).toBeLessThan(400);
  expect(pathPoint(pathLength)).toMatchObject({x:0,z:27,y:86});
  for(const side of [-1.32,0,1.32]){
    let last=17;
    for(let s=0;s<pathLength;s+=.25){
      const p=pathPoint(s),x=p.x+side*Math.cos(p.yaw),z=p.z-side*Math.sin(p.yaw);
      const y=floor(x,z,last);
      expect(Math.abs(y-last),String(s)).toBeLessThan(.221);
      expect(Math.abs(y-p.y)).toBeLessThan(.21);
      expect(blocked(x,z,y)).toBe(false);
      last=y;
    }
    for(let z=27;z>=-23;z-=.25)expect(blocked(side,z)).toBe(false);
  }
  for(const a of flights)for(let i=0;i<steps;i++){
    const p=pathPoint(a+(i+.5)*tread);
    expect(floor(p.x,p.z,p.y)).toBeCloseTo(pathPoint(a).y+.2*(i+1));
  }
});

it("blocks ring, arch and piers and synchronizes removed supports and collapse",()=>{
  for(const p of ramparts)expect(blocked(p.x,p.z)).toBe(true);
  expect(blocked(4,-21)).toBe(true);
  expect(blocked(0,-21,96)).toBe(true);
  const o=structuredClone(state.objects.find(o=>o.id===id)!);
  const root=catalogModel(id)!,posts=weathertopPosts();
  expect(framed(o)).toBe(true);
  modelTicks.get(root)!(0,0,0,0);
  for(const [i,p] of posts.slice(0,3).entries()){
    const x=summit.x+p.x,z=summit.z+p.z,y=summit.y+p.y;
    expect(blockedAtFortress(x,y,z,[o])).toBe(true);
    expect(strikeFrame(o,{x,y,z},18,false)).toEqual({hit:true,collapse:i===2});
    syncPosts(root,Number(o.props.brokenPosts));
    expect((root.getObjectByName("Amon Sûl piers") as T.InstancedMesh).count).toBe(posts.length-i-1);
    expect(blockedAtFortress(x,y,z,[o])).toBe(false);
  }
  o.props.destroyed=true;
  expect(blockedAtFortress(-3966,86,-2511,[o])).toBe(false);
  const p=pathPoint(flights[0]+.4);
  expect(supportHeight(summit.x+p.x,summit.z+p.z,p.y,p.y,0,[o])).toBe(p.y);
});

it("crossfades four decreasing tiers, limits fire lighting and hides beyond range",()=>{
  const root=catalogModel(id)!,tick=modelTicks.get(root)!;
  const cam=new T.OrthographicCamera(-200,200,200,-200,.1,800);cam.position.z=300;
  const {near,mid,far,hide}=weathertopLod;
  tick(0,0,0,0);
  const lights:T.PointLight[]=[];
  root.traverseVisible(o=>{if(o instanceof T.PointLight)lights.push(o);});
  expect(lights.length).toBeLessThanOrEqual(1);
  tick(0,1,35,0);
  expect(lights.every(l=>!l.visible)).toBe(true);
  tick(0,2,near+2,0);
  expect(root.children.length).toBe(1);
  tick(0,3,near+20,0);
  expect(root.children.length).toBe(2);
  let previous=85001;
  for(const [i,d] of [0,near+20,mid+20,far+20,hide+1].entries()){
    tick(0,4+i*2,d,0);tick(0,5+i*2,d,0);
    const cost=measureView(root,cam);
    expect(cost.triangles).toBeLessThan(previous);
    expect(cost.calls).toBeLessThanOrEqual(22);
    previous=cost.triangles;
    if(i===3)expect(cost).toEqual({triangles:2,calls:1});
    if(i===4)expect(cost.calls).toBe(0);
  }
});

it("leaves rendered headroom along the climb and through the surviving arch",()=>{
  const root=catalogModel(id)!;
  modelTicks.get(root)!(0,0,0,0);
  root.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0),0,2);
  for(let s=0;s<pathLength;s+=1){
    const p=pathPoint(s);
    for(const side of [-1.25,0,1.25]){
      const x=p.x+side*Math.cos(p.yaw),z=p.z-side*Math.sin(p.yaw);
      ray.ray.origin.set(x,floor(x,z,p.y)-summit.y+.23,z);
      expect(ray.intersectObject(root),String(s)).toHaveLength(0);
    }
  }
  ray.ray.origin.set(0,.2,-21);
  ray.far=12;
  const arch=ray.intersectObject(root)[0]?.point.y;
  expect(arch).toBeGreaterThan(8);
  expect(arch).toBeLessThan(10);
});
