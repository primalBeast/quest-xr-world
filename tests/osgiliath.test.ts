import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { buildHydrology } from "../src/client/hydrology.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { HeightGrid, installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { banks, bridge, deckY, dome, fracture, osgiliathFires, osgiliathArrivals, osgiliathLod, osgiliathPosts,
  osgiliathSites, osgiliathTemplate, ruins, stairZ } from "../src/shared/osgiliath.ts";
import { seedOsgiliath } from "../src/shared/osgiliathSeed.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { framed, strikeFrame } from "../src/shared/structure.ts";
import { dryTeleport, teleportDestinations, teleportPoseFor } from "../src/shared/teleport.ts";
import { ensureChunkDelta, sampleHeight, worldToChunk } from "../src/shared/terrain.ts";
import { blockedAtFortress, equilibriumY, supportHeight, WADE_DEPTH } from "../src/shared/waterPhysics.ts";

let state:WorldState,grid:HeightGrid,raw:HeightGrid,water:ReturnType<typeof buildHydrology>;
beforeAll(async()=>{
  const data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  grid=data.grid;
  raw=new HeightGrid(grid.width,grid.height,grid.samples,grid.size,grid.min,grid.max,grid.sea);
  water=buildHydrology(data.water);
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const floor=(x:number,z:number,last:number)=>supportHeight(x,z,last,grid.elevation(x,z),water.level(x,z,0),state.objects);
const blocked=(x:number,y:number,z:number)=>blockedAtFortress(x,y,z,state.objects);
function placed(id:string){
  const root=catalogModel(osgiliathTemplate)!;
  root.userData.objectId=id;
  return root;
}

it("migrates once within the catalog cap, preserving objects, portal transfers and destinations",()=>{
  expect(state.templates.length).toBeLessThanOrEqual(128);
  expect(seedOsgiliath(state)).toBe(false);
  const saved=structuredClone(state);
  saved.objects=saved.objects.filter(o=>!osgiliathSites.some(s=>s.id===o.id));
  saved.landmarks=saved.landmarks.filter(m=>!osgiliathArrivals.some(a=>a.id===m.id));
  const before=structuredClone(saved);
  saved.portalAway=[dome];
  expect(seedOsgiliath(saved)).toBe(true);
  expect(saved.objects.slice(0,before.objects.length)).toEqual(before.objects);
  expect(saved.templates).toEqual(before.templates);
  expect(saved.objects.some(o=>o.id===dome)).toBe(false);
  expect(seedOsgiliath(saved)).toBe(false);
  const names=teleportDestinations(state).map(d=>d.name);
  expect(names).toEqual(expect.arrayContaining([...teleportDestinations(before).map(d=>d.name),
    "Osgiliath","Osgiliath Bridge","Minas Tirith","Cirith Ungol","Bree","Treebeard"]));
  for(const {id,name,at} of osgiliathArrivals){
    const p=teleportPoseFor(state,id);
    expect(p).toMatchObject({name,x:at.x,z:at.z});
    expect(p.y).toBeCloseTo(at.y+.08);
    expect(p.yaw).toBeCloseTo(Math.sign(at.x-2473)*Math.PI/2);
    expect(dryTeleport(p,state)).toBe(true);
    expect(blocked(p.x,p.y,p.z)).toBe(false);
  }
});

it("blends the stepped banks before saved terrain edits and leaves the confluence alone",()=>{
  for(const [x,z,y] of [[2390,3640,12],[2565,3640,14],[2575,3655,18],[2388,3655,11],
    [2378,3668,10],[2560,3618,13],[2405,3640,8.2],[2541,3640,8.2]])
    expect(grid.elevation(x,z)).toBeCloseTo(y,1);
  for(const r of ruins)expect(grid.elevation(r.x,r.z)).toBeGreaterThan(8);
  for(const [x,z] of [[2344,3610],[2621,3650],[2479.9,3586.3],[2390,3694],[2560,3589]]){
    expect(grid.elevation(x,z)).toBe(raw.elevation(x,z));
    expect(Math.abs(grid.elevation(x-.001,z-.001)-grid.elevation(x+.001,z+.001))).toBeLessThan(.05);
  }
  const {chunkX,chunkZ}=worldToChunk(2575,3655),edits=new Map();
  ensureChunkDelta(edits,chunkX,chunkZ).heights!.fill(.7);
  expect(sampleHeight(2575,3655,state.biomeRules,edits)).toBeCloseTo(18.7);
});

it("keeps the Anduin deep, open and buoyant between the severed spans",()=>{
  for(let z=3605;z<=3678;z++){
    const y=water.level(2473,z,0);
    expect(y).toBeCloseTo(6,0);
    expect(grid.elevation(2473,z)).toBe(raw.elevation(2473,z));
    expect(y-floor(2473,z,20)).toBeGreaterThan(WADE_DEPTH);
    expect(blocked(2473,y,z)).toBe(false);
  }
  for(let z=3632.5;z<=3647.5;z+=.125){
    const width=fracture(z,-1)+fracture(z,1);
    expect(width).toBeGreaterThan(45);
    expect(width).toBeLessThan(55);
    for(const side of [-1,1]){
      const lip=2473+side*fracture(z,side);
      expect(floor(lip+side*.01,z,20)).toBeCloseTo(deckY(lip+side*.01));
      expect(floor(lip-side*.01,z,20)).toBeLessThan(6);
    }
  }
  const bed=floor(2473,3640,15);
  expect(bed).toBeCloseTo(4.5,0);
  const boat={...state.objects[0],templateId:"rowboat"};
  expect(equilibriumY(boat,6,bed)).toBeGreaterThan(5.5);
  expect(floor(2430,3640,6)).toBeLessThan(6);
  expect(blocked(2429.2,6,3640)).toBe(true);
  expect(blocked(2565,18,3651)).toBe(true);
  for(const r of ruins)expect(blocked(r.x,r.y,r.z)).toBe(true);
});

it("walks both streets, surviving decks, quays and tower stairs with mesh headroom",()=>{
  const scene=new T.Group();
  for(const site of osgiliathSites){
    const root=placed(site.id);
    root.position.copy(site);
    modelTicks.get(root)!(0,0,site.x,site.z);
    scene.add(root);
  }
  scene.updateMatrixWorld(true);
  // A roof well above eye height would pass the headroom check but
  // still cover the approach. Check the whole six-metre street to sky.
  const sky=new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0));
  for(let x=2372;x<=2400;x++)for(let z=3637;z<=3643;z++){
    sky.ray.origin.set(x,grid.elevation(x,z)+1.7,z);
    expect(sky.intersectObject(scene).length,`sky at ${x},${z}`).toBe(0);
  }
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0),0,1.8);
  function walk(x:number,z:number,u:number,v:number,start:number,target:number){
    let last=start;
    const n=Math.ceil(Math.hypot(u-x,v-z)*5);
    for(let i=0;i<=n;i++){
      const a=x+(u-x)*i/n,b=z+(v-z)*i/n,y=floor(a,b,last),label=[a,y,b].join(",");
      expect(Math.abs(y-last),label).toBeLessThan(.255);
      expect(blocked(a,last,b),label).toBe(false);
      if(!(i%5)){
        ray.ray.origin.set(a,y+.27,b);
        expect(ray.intersectObject(scene).length,label).toBe(0);
      }
      last=y;
    }
    expect(last).toBeCloseTo(target,1);
  }
  for(const {x,s} of banks){
    const end=2473+s*28;
    for(const z of [3638,3640,3642])walk(s<0?2390:2565,z,end,z,s<0?12:14,deckY(end));
    walk(x-5*s,3610,x-5*s,3670,8.2,8.2);
    walk(x-5*s,stairZ,x+10*s,stairZ,8.2,grid.elevation(x+10*s,stairZ));
    walk(x-8*s,3656,x-13.4*s,3656,8.2,5.68);
  }
  walk(2565,3640,2575,3640,14,14);
  walk(2575,3640,2575,3655,14,18.06);
});

it("removes broken supports from each shared-template assembly and releases destroyed decks",()=>{
  for(const site of osgiliathSites){
    const o=structuredClone(state.objects.find(o=>o.id===site.id)!);
    expect(framed(o)).toBe(true);
    const root=placed(o.id);
    modelTicks.get(root)!(0,0,0,0);
    for(const [i,p] of osgiliathPosts(o.id).slice(0,3).entries()){
      const x=site.x+p.x,y=site.y+p.y,z=site.z+p.z;
      expect(blockedAtFortress(x,y,z,[o])).toBe(true);
      expect(strikeFrame(o,{x,y,z},18,false)).toEqual({hit:true,collapse:i===2});
      syncPosts(root,Number(o.props.brokenPosts));
      expect((root.getObjectByName("Osgiliath piers") as T.InstancedMesh).count).toBe(3-i);
      expect(blockedAtFortress(x,y,z,[o]),site.id).toBe(false);
    }
    // A reload restores damage before the shared template selects its site.
    const restored=placed(o.id);
    syncPosts(restored,1);
    const tick=modelTicks.get(restored)!;
    tick(0,0,0,0);
    tick(0,1,osgiliathLod.near+25,0);
    expect(restored.children).toHaveLength(2);
    for(const tier of restored.children)
      expect((tier.getObjectByName("Osgiliath piers") as T.InstancedMesh).count).toBe(3);
    const [fx,fy,fz]=osgiliathFires(o.id)[0];
    expect(blockedAtFortress(fx,fy,fz,[o])).toBe(true);
    o.props.destroyed=true;
    expect(blockedAtFortress(fx,fy,fz,[o])).toBe(false);
    if(site.id===bridge){
      expect(blockedAtFortress(2516.8,6,3640,[o])).toBe(false);
      expect(supportHeight(2440,3640,14,4.5,6,[o])).toBe(4.5);
    }
  }
});

it("crossfades four decreasing tiers within the aggregate Quest budget",()=>{
  const cam=new T.OrthographicCamera(-600,600,600,-600,.1,1200);
  cam.position.z=600;
  const {near,mid,far,hide}=osgiliathLod;
  const totals=Array.from({length:5},()=>({triangles:0,calls:0}));
  for(const site of osgiliathSites){
    const root=placed(site.id),tick=modelTicks.get(root)!;
    tick(0,0,0,0);tick(0,1,near+2,0);
    expect(root.children).toHaveLength(1);
    let previous=Infinity;
    for(const [i,d] of [0,near+20,mid+20,far+20,hide+1].entries()){
      tick(0,2*i+2,d,0);
      if(i && i<4)expect(root.children).toHaveLength(2);
      tick(0,2*i+3,d,0);
      const cost=measureView(root,cam);
      expect(cost.triangles).toBeLessThan(previous);
      previous=cost.triangles;
      totals[i].triangles+=cost.triangles;
      totals[i].calls+=cost.calls;
    }
  }
  for(let i=1;i<totals.length;i++)expect(totals[i].calls).toBeLessThan(totals[i-1].calls);
  expect(totals[0].triangles).toBeLessThanOrEqual(110000);
  expect(totals[0].calls).toBeLessThanOrEqual(26);
  expect(totals[3].triangles).toBeLessThan(400);
  expect(totals[4]).toEqual({triangles:0,calls:0});
});

it("leaves the west street camera open and supports the inner arches up to the breach",()=>{
  const scene=new T.Group();
  for(const site of osgiliathSites){
    const root=placed(site.id);
    root.position.copy(site);
    modelTicks.get(root)!(0,0,site.x,site.z);
    scene.add(root);
  }
  scene.updateMatrixWorld(true);
  const sky=new T.Raycaster(new T.Vector3(2372,16.5,3636),new T.Vector3(0,1,0));
  expect(sky.intersectObject(scene)).toHaveLength(0);
  // The crowned road hides the water at arrival. Confirm both the
  // side view through the breach and the view down from the west lip.
  for(const eye of [new T.Vector3(2473,16,3588),new T.Vector3(2447,deckY(2447)+1.62,3640)]){
    const target=new T.Vector3(2473,water.level(2473,3640,0),3640);
    const sight=new T.Raycaster(eye,target.clone().sub(eye).normalize(),0,eye.distanceTo(target));
    expect(sight.intersectObject(scene).map(hit=>hit.point)).toEqual([]);
    for(let i=0;i<=48;i++){
      const p=eye.clone().lerp(target,i/48);
      expect(grid.elevation(p.x,p.z)).toBeLessThan(p.y);
    }
  }
  const down=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,2);
  for(const s of [-1,1])for(const z of [3638,3640,3642]){
    for(let d=40;d>=28;d-=.5){
      const x=2473+s*d,y=deckY(x);
      expect(blocked(x,y,z)).toBe(false);
      expect(floor(x,z,y)).toBeCloseTo(y,2);
      down.ray.origin.set(x,y+1,z);
      expect(down.intersectObject(scene)[0]?.distance).toBeCloseTo(1,2);
    }
    down.ray.origin.set(2473+s*21,20,z);
    expect(down.intersectObject(scene)).toHaveLength(0);
  }
});

it("routes weapon hits and nearby explosions through the shared damage and restore paths",()=>{
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  const site=osgiliathSites.find(s=>s.id===bridge)!;
  const points=osgiliathPosts(bridge).map(p=>({x:site.x+p.x,y:site.y+p.y,z:site.z+p.z}));
  const saved=()=>world.getState().objects.find(o=>o.id===bridge)!;
  const strike=world.applyForce(bridge,{kind:"slash",force:80,point:points[0]});
  expect(strike.damage).toBe(1);
  expect(saved().props.brokenPosts).toBe(1);
  world.explode(points[1]);
  expect(saved().props.brokenPosts).toBe(3);
  world.explode(points[2]);
  expect(saved().props.destroyed).toBe(true);
  expect(blockedAtFortress(points[3].x,6,3640,[saved()])).toBe(false);
  expect(supportHeight(2440,3640,15,4.5,6,[saved()])).toBe(4.5);
  world.restoreDestroyedObjects();
  expect(blockedAtFortress(points[3].x,6,3640,[saved()])).toBe(true);
  expect(supportHeight(2440,3640,15,4.5,6,[saved()])).toBeCloseTo(deckY(2440));
});
