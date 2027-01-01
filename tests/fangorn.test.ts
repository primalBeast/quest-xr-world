import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { treebeardPose } from "../src/client/fangornModels.ts";
import { IslandTerrain } from "../src/client/islandTerrain.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { centre, entLod, fangornArrivals, fangornLod, fangornSites, forestCover, forestDepth,
  trails, treebeard, woodland } from "../src/shared/fangorn.ts";
import { seedFangorn } from "../src/shared/fangornSeed.ts";
import { HeightGrid, installIsland, loadIsland } from "../src/shared/heightmap.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { dryTeleport, teleportDestinations, teleportPoseFor } from "../src/shared/teleport.ts";
import { ensureChunkDelta, sampleHeight, worldToChunk } from "../src/shared/terrain.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";

let grid:HeightGrid,state:WorldState;
beforeAll(async()=>{
  const data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  installIsland(data);grid=data.grid;
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const blocked=(x:number,z:number)=>blockedAtFortress(x,grid.elevation(x,z),z,state.objects);

it("seeds both dry, directed arrivals once without replacing existing destinations",()=>{
  expect(seedFangorn(state)).toBe(false);
  const names=teleportDestinations(state).map(d=>d.name);
  expect(names).toEqual(expect.arrayContaining(["Weathertop","Bree","Prancing Pony","Rivendell","Erebor Front Gate"]));
  for(const {id,name,at,look} of fangornArrivals){
    expect(names.filter(n=>n===name)).toHaveLength(1);
    const p=teleportPoseFor(state,id);
    expect(p).toMatchObject({x:at.x,z:at.z,name});
    expect(p.yaw).toBeCloseTo(Math.atan2(p.x-look.x,p.z-look.z));
    expect(dryTeleport(p,state)).toBe(true);
    const y=grid.elevation(p.x,p.z);
    expect(p.y).toBeCloseTo(y+.08);
    expect(supportHeight(p.x,p.z,p.y,y,0,state.objects)).toBeCloseTo(y);
    for(let i=0;i<32;i++)expect(blocked(p.x+3.8*Math.cos(i),p.z+3.8*Math.sin(i))).toBe(false);
  }
});

it("keeps the ancient stands on land, clear of Isengard, and solid at ground level",()=>{
  const {trees,rocks,logs,bank}=woodland();
  expect(trees.length).toBeGreaterThan(1500);
  expect(new Set(trees.map(t=>t.kind)).size).toBe(6);
  expect(trees.some(t=>t.height>=40 && t.r>=2)).toBe(true);
  expect(bank(-560,1277)).toBeCloseTo(5.8,1);
  for(const t of trees){
    expect(t.roots.length).toBeGreaterThanOrEqual(5);
    expect(t.roots.length).toBeLessThanOrEqual(8);
    expect(forestDepth(t.x,t.z)).toBeGreaterThan(t.r);
    expect(t.x-t.r).toBeGreaterThan(-620);
    expect(Math.hypot(t.x+810,t.z-990)).toBeGreaterThan(170);
    expect(bank(t.x,t.z)).toBeGreaterThan(t.r+7.99);
    expect(blocked(t.x,t.z)).toBe(true);
  }
  for(const p of rocks)expect(blocked(p.x,p.z)).toBe(true);
  for(const p of [...logs,...trees.slice(0,30).flatMap(t=>t.roots)]){
    const x=p.x+.4*p.length*Math.cos(p.angle),z=p.z+.4*p.length*Math.sin(p.angle);
    expect(blockedAtFortress(x,p.y+.4*p.rise,z,state.objects)).toBe(true);
  }
  expect(blocked(treebeard.x,treebeard.z)).toBe(true);
});

it("leaves both approaches and the walk to Treebeard open across the tread",()=>{
  for(const path of trails)for(let j=1;j<path.length;j++){
    const [a,b]=path[j-1],[c,d]=path[j],l=Math.hypot(c-a,d-b),u=(c-a)/l,v=(d-b)/l;
    for(let s=0;s<=l;s+=.5)for(const side of [-1.65,0,1.65]){
      const x=a+u*s-v*side,z=b+v*s+u*side;
      expect(blocked(x,z),[x,z].join()).toBe(false);
      expect(Math.abs(grid.elevation(x,z)-grid.elevation(x+u*.5,z+v*.5))).toBeLessThan(.35);
    }
  }
});

it("feathers the ground without grading and keeps paint and height deltas on top",()=>{
  expect(forestCover(41,850)).toBe(0);
  expect(forestCover(27.5,850)).toBeCloseTo(.5);
  expect(forestCover(15,850)).toBe(1);
  const {x,z}=centre,raw=new HeightGrid(grid.width,grid.height,grid.samples,grid.size,grid.min,grid.max,grid.sea);
  expect(grid.elevation(x,z)).toBe(raw.elevation(x,z));
  const edits=new Map(),{chunkX,chunkZ}=worldToChunk(x,z);
  const delta=ensureChunkDelta(edits,chunkX,chunkZ);
  delta.heights!.fill(.7);delta.paint!.fill(2);
  const y=sampleHeight(x,z,state.biomeRules,edits);
  expect(y).toBeCloseTo(grid.elevation(x,z)+.7);
  const terrain=new IslandTerrain(grid,new T.MeshBasicMaterial());
  terrain.update(x,z,edits);
  let found=false;
  for(const m of terrain.group.children)if(m instanceof T.Mesh){
    const {position,wood,paint}=m.geometry.attributes;
    for(let i=0;i<position.count;i++)if(position.getX(i)===x && position.getZ(i)===z){
      found=true;
      expect(position.getY(i)).toBeCloseTo(y);
      expect(wood.getX(i)).toBe(1);
      expect(paint.getW(i)).toBe(1);
    }
  }
  expect(found).toBe(true);
});

it("crossfades four decreasing tiers and bounds combined instance submissions",()=>{
  const cam=new T.OrthographicCamera(-1500,1500,1500,-1500,.1,4000);cam.position.z=1800;
  const totals=[0,1,2,3,4].map(()=>({triangles:0,calls:0}));
  for(const [i,site] of fangornSites.entries()){
    const root=catalogModel(site.id)!,tick=modelTicks.get(root)!;
    const {near,mid,far,hide,hysteresis}=i?entLod:fangornLod;
    let previous=Infinity;
    for(const [j,d] of [0,near+20,mid+20,far+20,hide+1].entries()){
      tick(0,j*3,d,0);
      if(j===1)expect(measureView(root,cam).calls).toBeGreaterThan(i?5:1);
      tick(0,j*3+1,d,0);
      const cost=measureView(root,cam);
      expect(cost.triangles).toBeLessThan(previous);
      previous=cost.triangles;
      totals[j].triangles+=cost.triangles;totals[j].calls+=cost.calls;
      if(!j){
        tick(0,2,near+hysteresis*.5,0);
        expect(root.visible).toBe(true);
        if(!i)expect(root.getObjectsByProperty("isInstancedMesh",true).length).toBeGreaterThan(10);
      }
    }
  }
  expect(totals[0].triangles).toBeLessThan(110000);
  expect(totals[0].calls).toBeLessThanOrEqual(26);
  expect(totals[3].triangles).toBeLessThan(1000);
  expect(totals[4]).toEqual({triangles:0,calls:0});
});

it("breathes, sways and blinks at repeatable times in the live model",()=>{
  const root=catalogModel("fangorn-treebeard")!,tick=modelTicks.get(root)!;
  for(const t of [0,7.74,1.4,7.74]){
    tick(0,t,0,15);
    const pose=treebeardPose(t),chest=root.getObjectByName("Treebeard shoulders")!;
    expect(chest.position.y).toBe(pose.rise);
    expect(chest.rotation.y).toBe(pose.sway);
    expect(root.getObjectByName("Treebeard eyes")!.scale.y).toBeCloseTo(t===7.74?.02:1);
  }
  const crown=new T.Box3().setFromObject(root,true).max.y;
  expect(crown).toBeGreaterThan(13.5);
  expect(crown).toBeLessThan(14.5);
  expect(treebeardPose(1.4).rise).toBeGreaterThan(.04);
});

it("keeps the view to Treebeard clear and budgets both assemblies from one camera",()=>{
  const scene=new T.Group(),cam=new T.OrthographicCamera(-1500,1500,1500,-1500,.1,4000);
  cam.position.z=2000;
  const models=fangornSites.map(s=>{
    const root=catalogModel(s.id)!;
    root.position.copy(s);scene.add(root);
    return {root,tick:modelTicks.get(root)!};
  });
  const samples=[[-330,805],[-300,850],[-420,835],[-560,1277],[-580,970],[-170,720],[-350,790],[-520,1260],[-545,1258],[-300,856],[-330,806]];
  for(const [j,[x,z]] of samples.entries()){
    for(const m of models){m.tick(0,j*2,x,z);m.tick(0,j*2+1,x,z);}
    const cost=measureView(scene,cam);
    expect(cost.triangles).toBeLessThan(110000);
    expect(cost.calls).toBeLessThanOrEqual(26);
    if(j===0){
      const eye=new T.Vector3(x,grid.elevation(x,z)+1.62,z);
      const toFace=models[1].root.getObjectByName("Treebeard eyes")!.getWorldPosition(new T.Vector3()).sub(eye);
      const ray=new T.Raycaster(eye,toFace.clone().normalize(),0,toFace.length());
      const solids:T.Mesh[]=[];
      models[0].root.traverseVisible(o=>{if(o instanceof T.Mesh && !o.material.transparent)solids.push(o);});
      expect(ray.intersectObjects(solids,false)).toHaveLength(0);
    }
  }
});
