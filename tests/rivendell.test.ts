import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { buildHydrology } from "../src/client/hydrology.ts";
import { rivendellLandscape } from "../src/client/rivendellModels.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { HeightGrid, installIsland, loadIsland, type Island } from "../src/shared/heightmap.ts";
import { applyPhysicalForce, defaultPhysics } from "../src/shared/physics.ts";
import { bridgeHeight, cascade, channelHeight, footHeight, rivendellArrivals, rivendellPosts, rivendellSites,
  rivendellWorld, RIVENDELL_Y as Y, stairs, streams } from "../src/shared/rivendell.ts";
import { seedRivendell } from "../src/shared/rivendellSeed.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { blastDistance } from "../src/shared/structure.ts";
import { dryTeleport, resolveTeleport, teleportDestinations } from "../src/shared/teleport.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";
import { RIVENDELL_BUDGET } from "../src/shared/xrPerf.ts";

let data:Island,state:WorldState;
beforeAll(async()=>{
  data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const local=(x:number,z:number)=>rivendellWorld({x,z});
const assemblies=()=>rivendellSites.map(s=>structuredClone(state.objects.find(o=>o.id===s.id)!));

it("includes both streams, spray, vegetation and intact supports in each per-eye budget",()=>{
  const camera=new T.OrthographicCamera(-500,500,500,-500,.1,1000);
  camera.position.z=500;
  const roots=rivendellSites.map(s=>{
    const root=catalogModel(s.id)!;
    return {root,tick:modelTicks.get(root)!};
  });
  const landscape=rivendellLandscape(data.grid);
  landscape.root.position.set(0,0,0);
  for(const [d,tier] of [[189,"near"],[190,"mid"],[680,"far"],[4199,"far"]] as const){
    let calls=0,triangles=0;
    for(const {root,tick} of [...roots,landscape]){
      tick(0,1,d,0);
      const cost=measureView(root,camera);
      expect(cost.calls).toBeGreaterThan(1);
      calls+=cost.calls;
      triangles+=cost.triangles;
    }
    expect(calls).toBeLessThanOrEqual(RIVENDELL_BUDGET[tier].calls);
    expect(triangles).toBeLessThanOrEqual(RIVENDELL_BUDGET[tier].triangles);
  }
  landscape.tick(0,0,4200,0);
  expect(landscape.root.visible).toBe(false);
  roots.forEach(({root,tick},i)=>{
    syncPosts(root,5);
    for(const d of [4200,700,200,0]){
      tick(0,0,d,0);
      expect(root.visible).toBe(d<4200);
      expect((root.children[0] as T.InstancedMesh).count).toBe(rivendellPosts(rivendellSites[i].id).length-2);
    }
  });
});

it("keeps mark 18 and faces the house and council from dry, flat, unobstructed decks",()=>{
  for(const a of rivendellArrivals){
    const mark=state.landmarks.filter(m=>m.name===a.name);
    expect(mark).toHaveLength(1);
    const at=rivendellWorld(a.at),look=rivendellWorld(a.look);
    expect(mark[0]).toMatchObject({id:a.id,position:{...at,y:Y}});
    const destination=teleportDestinations(state).find(d=>d.id===a.id)!;
    expect(destination).toMatchObject({lookX:look.x,lookZ:look.z});
    const pose=resolveTeleport(destination,state);
    expect(pose).toMatchObject(at);
    expect(pose.y).toBeCloseTo(Y+.08);
    expect(pose.yaw).toBeCloseTo(Math.atan2(at.x-look.x,at.z-look.z));
    expect(dryTeleport(pose,state)).toBe(true);
    expect(data.grid.normal(at.x,at.z,{x:0,y:0,z:0}).y).toBeCloseTo(1);
    expect(blockedAtFortress(at.x,pose.y,at.z,state.objects)).toBe(false);
  }
});

it("keeps the Bruinen bed unchanged and joins each descending channel to river triangles",()=>{
  const g=data.grid,raw=new HeightGrid(g.width,g.height,g.samples,g.size,g.min,g.max,g.sea);
  const water=buildHydrology(data.water);
  for(let x=-70;x<=70;x+=5)for(let z=72;z<160;z+=4){
    const p=local(x,z);
    expect(g.elevation(p.x,p.z)).toBe(raw.elevation(p.x,p.z));
  }
  for(const x of streams){
    const path=cascade(x);
    for(let i=1;i<path.length;i++)expect(path[i][1]).toBeLessThan(path[i-1][1]);
    for(let z=-129;z<=96;z++){
      const p=local(x,z);
      expect(g.elevation(p.x,p.z),String([x,z])).toBeLessThan(Y+channelHeight(x,z));
    }
    const end=path.at(-1)!,p=local(x,end[0]);
    expect(Y+end[1]).toBeLessThan(water.level(p.x,p.z,0));
  }
  const p=local(0,101);
  expect(water.level(p.x,p.z,0)).toBeGreaterThan(209);
  expect(Y+bridgeHeight(101)-water.level(p.x,p.z,0)).toBeGreaterThan(44);
});

it("walks bank to bank, over the gallery streams and up every tread to the loggia",()=>{
  const objects=assemblies();
  function walk(x:number,z:number,y:number){
    const p=local(x,z),h=data.grid.elevation(p.x,p.z);
    expect(h,String([x,z])).toBeLessThanOrEqual(y+Y);
    expect(blockedAtFortress(p.x,Y+y-.21,p.z,objects),String([x,z])).toBe(false);
    expect(supportHeight(p.x,p.z,Y+y-.21,h,0,objects),String([x,z])).toBeCloseTo(Y+y,5);
  }
  for(let z=26.25;z<202;z+=.5)walk(0,z,bridgeHeight(z));
  for(const z of [26,202]){
    const p=local(0,z);
    expect(data.grid.elevation(p.x,p.z)).toBeCloseTo(Y,1);
  }
  for(const sign of [-1,1])for(let x=20.25;x<32;x+=.25)walk(x*sign,10,footHeight(x));
  for(const {z,y} of stairs)walk(0,z,y);
  walk(-48,30,0);
  walk(-48,32.5,0);
  walk(-48,32.5,6.8);
  walk(2,-21,7);
  for(const [x,z,y] of [[0,-31,7],[48,-21,0],[-48,-17,0],[48,10,0]]){
    const p=local(x,z);
    expect(blockedAtFortress(p.x,Y+y,p.z,objects)).toBe(true);
  }
  const p=local(0,114);
  objects[2].props.destroyed=true;
  expect(supportHeight(p.x,p.z,Y+9,208,0,objects)).toBe(208);
});

it("targets rotated supports and removes the corresponding collision on collapse",()=>{
  assemblies().forEach((o,i)=>{
    expect(defaultPhysics(o.id,o.name)).toMatchObject({mass:480000,grabbable:false,flammable:false});
    const site=rivendellSites[i];
    const points=rivendellPosts(o.id).slice(0,3).map(p=>({...local(site.x+p.x,site.z+p.z),y:Y+p.y}));
    points.forEach((point,j)=>{
      expect(blastDistance(o,point,300)).toBeCloseTo(0);
      expect(blockedAtFortress(point.x,point.y,point.z,[o])).toBe(true);
      expect(applyPhysicalForce(o,{kind:"blast",area:true,point,force:82}).destroyed).toBe(j===2);
      expect(blockedAtFortress(point.x,point.y,point.z,[o])).toBe(false);
    });
    expect(o.props.brokenPosts).toBe(7);
  });
});

it("upgrades once without moving saved objects or restoring deleted landmarks and structures",()=>{
  const saved=structuredClone(state);
  expect(assemblies().length).toBe(3);
  expect(seedRivendell(saved)).toBe(false);
  saved.templates=saved.templates.filter(t=>!t.id.startsWith("rivendell-"));
  saved.objects=saved.objects.filter(o=>!o.id.startsWith("rivendell-"));
  saved.landmarks=saved.landmarks.filter(m=>m.id!=="council-of-elrond");
  const original=structuredClone(saved.objects);
  expect(seedRivendell(saved)).toBe(true);
  expect(saved.objects.slice(0,original.length)).toEqual(original);
  expect(saved.objects.length).toBe(original.length+3);
  saved.objects=saved.objects.filter(o=>o.id!=="rivendell-house");
  saved.landmarks=saved.landmarks.filter(m=>!rivendellArrivals.some(a=>a.id===m.id));
  expect(seedRivendell(saved)).toBe(false);
  expect(saved.objects.some(o=>o.id==="rivendell-house")).toBe(false);
  expect(saved.landmarks.some(m=>m.name==="Rivendell")).toBe(false);
});

it("matches rendered walking surfaces and preserves open space underneath the long arch",()=>{
  for(const site of rivendellSites){
    const root=catalogModel(site.id)!;
    modelTicks.get(root)!(0,0,0,0);
    root.position.set(site.x,0,site.z);
    root.updateMatrixWorld(true);
    function tread(x:number,z:number,y:number){
      const ray=new T.Raycaster(new T.Vector3(x,y+1.7,z),new T.Vector3(0,-1,0));
      const hit=ray.intersectObject(root)[0];
      expect(hit?.point.y,String([x,z])).toBeCloseTo(y,1);
    }
    if(site.id==="rivendell-bridge"){
      for(let z=27;z<202;z+=3)tread(0,z,bridgeHeight(z));
      const p=local(0,101);
      expect(blockedAtFortress(p.x,212,p.z,assemblies())).toBe(false);
    }else if(site.id==="rivendell-house"){
      for(const step of stairs)tread(0,step.z,step.y);
    }else{
      for(const x of streams)tread(x,10,footHeight(x));
      tread(48,6,0);
      tread(0,0,0);
      tread(-48,25,0);
      tread(-48,32.5,6.8);
    }
  }
});
