import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { shelobPose } from "../src/client/cirithUngolModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { cave, cirithTemplate, cirithFlights, cirithPosts, cirithUngolArrivals, cirithUngolLod, cirithUngolSites,
  flightPoint, pass, tower, tunnelSection, watcherZ, watchers } from "../src/shared/cirithUngol.ts";
import { seedCirithUngol } from "../src/shared/cirithUngolSeed.ts";
import { HeightGrid, installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { mordorCoverage } from "../src/shared/mordor.ts";
import type { Vec3, WorldState } from "../src/shared/schema.ts";
import { framed, strikeFrame } from "../src/shared/structure.ts";
import { dryTeleport, teleportDestinations, teleportPoseFor } from "../src/shared/teleport.ts";
import { ensureChunkDelta, sampleHeight, worldToChunk } from "../src/shared/terrain.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";

let grid:HeightGrid,raw:HeightGrid,state:WorldState;
beforeAll(async()=>{
  const data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  grid=data.grid;
  raw=new HeightGrid(grid.width,grid.height,grid.samples,grid.size,grid.min,grid.max,grid.sea);
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
  expect(state.templates.length).toBeLessThanOrEqual(128);
});
function placed(id:string){
  const root=catalogModel(cirithTemplate)!;
  root.userData.objectId=id;
  return root;
}
const floor=(x:number,z:number,last:number)=>supportHeight(x,z,last,grid.elevation(x,z),0,state.objects);
const blocked=(x:number,y:number,z:number)=>blockedAtFortress(x,y,z,state.objects);

it("seeds once and preserves existing destinations alongside five dry, facing arrivals",()=>{
  expect(seedCirithUngol(state)).toBe(false);
  const migrated=structuredClone(state);
  migrated.templates=migrated.templates.filter(t=>t.id!==cirithTemplate);
  migrated.objects=migrated.objects.filter(o=>o.templateId!==cirithTemplate);
  migrated.landmarks=migrated.landmarks.filter(m=>!cirithUngolArrivals.some(a=>a.id===m.id));
  const before=structuredClone(migrated.objects);
  migrated.portalAway=[tower];
  expect(seedCirithUngol(migrated)).toBe(true);
  expect(migrated.objects.slice(0,before.length)).toEqual(before);
  expect(migrated.objects.some(o=>o.id===tower)).toBe(false);
  expect(seedCirithUngol(migrated)).toBe(false);
  const names=teleportDestinations(state).map(d=>d.name);
  expect(names).toEqual(expect.arrayContaining(["Bree","Weathertop","Fangorn Forest","Treebeard","Cirith Ungol","Shelob's Lair"]));
  for(const {id,name,at,look} of cirithUngolArrivals){
    const p=teleportPoseFor(state,id);
    expect(p).toMatchObject({name,x:at.x,z:at.z});
    expect(p.y).toBeCloseTo(at.y+.08);
    expect(p.yaw).toBeCloseTo(Math.atan2(at.x-look.x,at.z-look.z));
    expect(dryTeleport(p,state)).toBe(true);
    expect(blocked(p.x,p.y,p.z)).toBe(false);
    expect(floor(p.x,p.z,900)).toBeCloseTo(at.y);
  }
});

function* route(side:number){
  for(const f of cirithFlights){
    if(f.id===pass && !f.i)for(let x=3520;x<=3760;x+=.2){
      const t=tunnelSection(x);
      yield {x,y:t.y,z:t.z+side};
    }
    const n=Math.ceil(f.length/.2);
    for(let i=0;i<=n;i++)yield flightPoint(f,f.length*i/n,side*Math.min(1,i/10,(n-i)/10));
  }
}

it("walks both ways from the valley through both portals and the pass to the gate",()=>{
  for(const f of cirithFlights)if(f.count){
    expect(f.rise/f.count).toBeGreaterThanOrEqual(.20);
    expect(f.rise/f.count).toBeLessThanOrEqual(.25);
  }
  for(const side of [0,-.9,.9]){
    const points=[...route(side)];
    if(side<0)points.reverse();
    let last=points[0].y;
    for(const {x,y,z} of points){
      const level=floor(x,z,last),label=[x,y,z].join(",");
      expect(Math.abs(level-last),label).toBeLessThan(.25);
      expect(Math.abs(level-y),label).toBeLessThan(.12);
      expect(blocked(x,last,z),label).toBe(false);
      last=level;
    }
  }
});

it("keeps rock over the bore, both mouths open, outer slopes intact and saved edits on top",()=>{
  for(const [x,y,z] of [[3120,306,3490],[3400,525,3460],[3520,662,3470],[3760,718,3510],[3805,730,3530],[3868,758,3512],[3850,765,3490]]){
    expect(Math.abs(grid.elevation(x,z)-y)).toBeLessThan(.2);
    expect(mordorCoverage("middle-earth",x,z)).toBeGreaterThan(.8);
  }
  for(let x=3527;x<=3753;x++){
    const t=tunnelSection(x);
    for(const z of [t.z-t.north,t.z,t.z+t.south]){
      const roof=grid.elevation(x,z);
      expect(roof).toBeGreaterThan(t.y+t.height+4);
      expect(floor(x,z,roof)).toBeCloseTo(roof);
    }
    expect(floor(x,t.z,t.y)).toBeCloseTo(t.y);
  }
  for(const x of [3520,3760])for(let z=3420;z<3550;z++){
    expect(Math.abs(grid.elevation(x-.001,z)-grid.elevation(x+.001,z))).toBeLessThan(.05);
  }
  for(const [x,z] of [[2987,3421],[3050,3490],[3400,3400],[3800,3560],[3900,3500]])
    expect(grid.elevation(x,z)).toBe(raw.elevation(x,z));
  const {chunkX,chunkZ}=worldToChunk(3805,3530),edits=new Map();
  ensureChunkDelta(edits,chunkX,chunkZ).heights!.fill(.7);
  expect(sampleHeight(3805,3530,state.biomeRules,edits)).toBeCloseTo(grid.elevation(3805,3530)+.7);
});

it("blocks the ravine edges, tunnel walls, Watchers, keep and wall, and removes damaged piers",()=>{
  for(const f of cirithFlights.filter(f=>f.rise)){
    const p=flightPoint(f,f.length/2,f.width/2+.35);
    expect(blocked(p.x,p.y,p.z)).toBe(true);
  }
  for(const x of [3530,3552,3580,3620,3674,3718,3745]){
    const t=tunnelSection(x);
    expect(blocked(x,t.y,t.z-t.north)).toBe(true);
    expect(blocked(x,t.y,t.z+t.south)).toBe(true);
  }
  watchers.forEach((x,i)=>expect(blocked(x,758,watcherZ[i])).toBe(true));
  expect(blocked(3850,765,3490)).toBe(true);
  expect(blocked(3850,758,3512)).toBe(true);
  expect(blocked(3868,765,3512)).toBe(true);
  const o=structuredClone(state.objects.find(o=>o.id===tower)!);
  expect(framed(o)).toBe(true);
  const root=placed(tower);
  modelTicks.get(root)!(0,0,0,0);
  for(const [i,p] of cirithPosts.slice(0,3).entries()){
    const x=3850+p.x,y=765+p.y,z=3490+p.z;
    expect(blockedAtFortress(x,y,z,[o])).toBe(true);
    expect(strikeFrame(o,{x,y,z},18,false)).toEqual({hit:true,collapse:i===2});
    syncPosts(root,Number(o.props.brokenPosts));
    expect((root.getObjectByName("Cirith Ungol piers") as T.InstancedMesh).count).toBe(3-i);
    expect(blockedAtFortress(x,y,z,[o])).toBe(false);
  }
  o.props.destroyed=true;
  expect(blockedAtFortress(3850,765,3490,[o])).toBe(false);
});

it("crossfades four decreasing tiers and hides all geometry past range",()=>{
  const cam=new T.OrthographicCamera(-600,600,600,-600,.1,1200);
  cam.position.z=600;
  const {near,mid,far,hide}=cirithUngolLod;
  const totals=Array.from({length:5},()=>({triangles:0,calls:0}));
  for(const {id} of cirithUngolSites){
    const root=placed(id),tick=modelTicks.get(root)!;
    tick(0,0,0,0);
    tick(0,1,near+2,0);
    expect(root.children).toHaveLength(1);
    let previous=Infinity;
    for(const [i,d] of [0,near+20,mid+20,far+20,hide+1].entries()){
      tick(0,2*i+2,d,0);
      if(i>0 && i<4)expect(root.children).toHaveLength(2);
      tick(0,2*i+3,d,0);
      const cost=measureView(root,cam);
      expect(cost.triangles).toBeLessThan(previous);
      previous=cost.triangles;
      totals[i].triangles+=cost.triangles;
      totals[i].calls+=cost.calls;
    }
  }
  expect(totals[0].triangles).toBeLessThanOrEqual(110000);
  expect(totals[0].calls).toBeLessThanOrEqual(26);
  expect(totals[3].triangles).toBeLessThan(400);
  expect(totals[4]).toEqual({triangles:0,calls:0});
});

it("animates Shelob deterministically and leaves headroom in the actual meshes",()=>{
  const scene=new T.Group();
  for(const site of cirithUngolSites){
    const root=placed(site.id),tick=modelTicks.get(root)!;
    root.position.copy(site);
    tick(0,0,site.x,site.z);
    if(site.id===cave){
      const abdomen=root.getObjectByName("Shelob abdomen")!;
      for(const t of [1,4,1]){
        tick(.1,t,site.x,site.z);
        expect(abdomen.scale.y).toBeCloseTo(shelobPose(t).breath);
        expect(abdomen.scale.y).not.toBe(1);
      }
    }
    scene.add(root);
  }
  scene.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0),0,1.85);
  function clear(p:Vec3){
    ray.ray.origin.copy(p).y+=.29;
    expect(ray.intersectObject(scene).length,JSON.stringify(p)).toBe(0);
  }
  for(const f of cirithFlights)for(let s=0;s<f.length;s+=2)
    for(const offset of [-.9,0,.9])clear(flightPoint(f,s,offset));
  for(let x=3520;x<=3760;x++){
    const t=tunnelSection(x);
    for(const offset of [-1.4,0,1.4])clear({...t,z:t.z+offset});
  }
});

it("keeps the saddle walkable and the tower, arch and both Watchers in view",()=>{
  const scene=new T.Group();
  for(const site of cirithUngolSites.filter(s=>s.id===pass || s.id===tower)){
    const root=placed(site.id);
    root.position.copy(site);
    modelTicks.get(root)!(0,0,site.x,site.z);
    scene.add(root);
  }
  scene.updateMatrixWorld(true);
  const v=T.Vector3;
  const targets=[new v(3850,800,3490),new v(3850,845,3490),new v(3868,766,3514.85),
    ...watchers.map((x,i)=>new v(x,763,watcherZ[i]))];
  for(const eye of [new v(3800,731.8,3534),new v(3805,731.62,3530)]){
    const ground=floor(eye.x,eye.z,730);
    expect(blocked(eye.x,ground,eye.z)).toBe(false);
    expect(ground).toBeCloseTo(730,0);
    for(const target of targets){
      const dir=target.clone().sub(eye).normalize();
      const distance=target.distanceTo(eye);
      const ray=new T.Raycaster(eye,dir,0,distance);
      expect(ray.intersectObject(scene.children[0])).toHaveLength(0);
      // The original camera aims through the western curtain wall.
      // The lantern should be visible above it and the gate below it.
      const hit=ray.intersectObject(scene.children[1])[0];
      const reach=hit?.distance??distance;
      if(target.x===3850){
        expect(hit?.point.y).toBeGreaterThan(target.y===800?765:820);
      }else expect(distance-reach).toBeLessThan(1.5);
      let clearance=Infinity;
      for(let d=0;d<reach;d+=.25){
        const p=ray.ray.at(d,new v());
        clearance=Math.min(clearance,p.y-grid.elevation(p.x,p.z));
      }
      expect(clearance).toBeGreaterThan(.5);
    }
  }
});
