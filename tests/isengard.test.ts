import { buildHydrology } from "../src/client/hydrology.ts";
import { seedMiddleEarth } from "../src/shared/middleEarthSeed.ts";
import { HELMS_X, HELMS_Z, helmsDeepHeight } from "../src/shared/helmsDeep.ts";
import { SHIRE_X, SHIRE_Z, shireHeight } from "../src/shared/shire.ts";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { expect, it } from "vitest";
import { isengardModel } from "../src/client/isengardModels.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { LocalPhysics } from "../src/client/localPhysics.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { HeightGrid, installIsland, islandFolder, loadIsland } from "../src/shared/heightmap.ts";
import { isengardLocal, isengardArrivals, isengardPits, isengardPosts, isengardSites, isengardWorld } from "../src/shared/isengard.ts";
import { applyPhysicalForce, readPhysics } from "../src/shared/physics.ts";
import { dryTeleport, resolveTeleport, teleportDestinations } from "../src/shared/teleport.ts";
import { supportHeight } from "../src/shared/waterPhysics.ts";
import { ISENGARD_BUDGET } from "../src/shared/xrPerf.ts";

it("keeps the avenue clear through the vault and matches steps and decks to rendered surfaces",async()=>{
  const data=await loadIsland(n=>readFile("public"+islandFolder+n));
  installIsland(data);
  const db=createMemoryStore(),world=openWorld(db),lib=new WorldLibrary(db,world);
  lib.migrate();
  const state=lib.preview("middle-earth");
  const sites=isengardSites.map(({id})=>state.objects.find(o=>o.id===id)!);
  const roots=sites.map(o=>{
    const {root,tick}=isengardModel(o.templateId);
    root.position.copy(o.position);
    tick(0,0,root.position.x,root.position.z);
    root.updateMatrixWorld(true);
    return root;
  });
  for(const arrival of isengardArrivals){
    const dest=teleportDestinations(state).find(d=>d.id===arrival.id)!;
    expect(resolveTeleport(dest,state)).toMatchObject({...isengardWorld(arrival.at),y:55.08});
  }
  for(const dx of [-4,0,4]){
    const {x,z}=isengardWorld({x:dx,z:100});
    for(const y of [55.25,56.75,57.5]){
      const ray=new T.Raycaster(new T.Vector3(x,y,z),new T.Vector3(0,0,-1),0,82);
      expect(ray.intersectObjects(roots)).toHaveLength(0);
    }
    for(let i=0;i<=82;i++)expect(supportHeight(x,z-i,55,data.grid.elevation(x,z-i),0,sites)).toBe(55);
  }
  for(const dx of [-1,0,1]){
    const {x,z}=isengardWorld({x:dx,z:17});
    const ray=new T.Raycaster(new T.Vector3(x,60,z),new T.Vector3(0,0,-1));
    const door=ray.intersectObjects(roots)[0].point;
    expect(z-door.z).toBeGreaterThan(9);
    expect(z-door.z).toBeLessThan(10);
  }
  for(const pit of isengardPits){
    const {x,z}=isengardWorld(pit);
    expect(supportHeight(x,z,55,data.grid.elevation(x,z),0,sites)).toBe(55-pit.depth);
  }
  for(const [dz,y] of [[92,67],[6.4,124],[8.5,124],[8.5,58.6],...Array.from({length:20},(_,i)=>[9.2+i*.4,58.6-i*.18])]){
    const {x,z}=isengardWorld({x:0,z:dz});
    const ray=new T.Raycaster(new T.Vector3(x,y+1,z),new T.Vector3(0,-1,0));
    expect(ray.intersectObjects(roots)[0].point.y).toBeCloseTo(y);
    expect(supportHeight(x,z,y,55,0,sites)).toBeCloseTo(y);
  }
  const local=new LocalPhysics(false);
  local.merge(state);
  for(const site of sites){
    expect(readPhysics(site)).toMatchObject({material:"stone",mass:480000,hp:5});
    const post=isengardPosts(site.id)[0];
    const point=new T.Vector3().copy(site.position).add(post);
    applyPhysicalForce(site,{kind:"torch",force:1,point});
    expect(site.props.torchUntil).toBeUndefined();
    local.explode(state,point,null,new Set(),()=>55);
    expect(local.merge(state).objects.find(o=>o.id===site.id)?.props.brokenPosts,site.id).toBe(1);
    world.explode(point,[],site.id);
    expect(world.objects.get(site.id)?.props.brokenPosts).toBe(1);
  }
  for(const site of sites)site.props.destroyed=true;
  expect(supportHeight(-810,1082,67,55,0,sites)).toBe(55);
});

it("budgets all four intact models and preserves missing supports across tier changes",()=>{
  const camera=new T.OrthographicCamera(-200,200,200,-200,.1,500);
  camera.position.z=200;
  const models=isengardSites.map(site=>isengardModel(site.id));
  let previous=Infinity;
  for(const d of [0,140,500,3000,4200]){
    let triangles=0,calls=0,plumes=0;
    for(const {root,tick} of models){
      tick(0,0,d,0);
      root.traverseVisible(mesh=>{
        if(mesh instanceof T.Mesh && mesh.geometry.hasAttribute("phase")){
          plumes++;
          expect(mesh.material.depthWrite).toBe(false);
          expect(mesh.material.transparent).toBe(true);
        }
      });
      const count=measureView(root,camera);
      expect(root.visible).toBe(d<4200);
      triangles+=count.triangles;
      calls+=count.calls;
    }
    expect(plumes).toBe(d<500?2:0);
    if(d===4200){
      expect({triangles,calls}).toEqual({triangles:0,calls:0});
      continue;
    }
    if(d<3000)expect(triangles).toBeLessThan(previous);
    else expect(triangles).toBe(previous);
    previous=triangles;
    expect(calls).toBeGreaterThanOrEqual(models.length);
    const budget=d<140?ISENGARD_BUDGET.near:d<500?ISENGARD_BUDGET.mid:ISENGARD_BUDGET.far;
    expect(triangles).toBeLessThanOrEqual(budget.triangles);
    expect(calls).toBeLessThanOrEqual(budget.calls);
  }
  for(const [i,{root,tick}] of models.entries()){
    root.userData.syncPosts(5);
    for(const d of [0,300,3000,0]){
      tick(0,0,d,0);
      const posts=root.children.find(o=>o instanceof T.InstancedMesh) as T.InstancedMesh;
      expect(posts.count).toBe(isengardPosts(isengardSites[i].id).length-2);
    }
  }
});

it("upgrades Middle-earth once, preserves deletions and leaves Starter Island untouched",async()=>{
  const data=await loadIsland(n=>readFile("public"+islandFolder+n));
  installIsland(data);
  const db=createMemoryStore(),lib=new WorldLibrary(db,openWorld(db));
  lib.migrate();
  const fresh=lib.preview("middle-earth"),old=structuredClone(fresh);
  const arrivals=[{id:"isengard",name:"Isengard",z:1064},{id:"orthanc",name:"Orthanc",z:1017}];
  const isArrival=({id}:{id:string})=>arrivals.some(a=>a.id===id);
  const catalog=lib.exportCatalog();
  old.objects=old.objects.filter(o=>!o.templateId.startsWith("isengard-"));
  old.templates=old.templates.filter(t=>!t.id.startsWith("isengard-"));
  old.landmarks=old.landmarks.filter(m=>!isArrival(m));
  catalog.worlds.find(w=>w.id==="middle-earth")!.payload=JSON.stringify(old);
  const store=createMemoryStore(),upgrade=new WorldLibrary(store,openWorld(store));
  upgrade.importCatalog(catalog);
  const saved=upgrade.preview("middle-earth");
  expect(saved.objects.filter(o=>!o.templateId.startsWith("isengard-"))).toEqual(old.objects);
  const starter=upgrade.preview("starter-island");
  expect(seedMiddleEarth(starter)).toBe(false);
  expect(starter).toEqual(lib.preview("starter-island"));
  expect(starter.objects.some(o=>o.templateId.startsWith("isengard-"))).toBe(false);
  expect(starter.templates.some(t=>t.id.startsWith("isengard-"))).toBe(false);
  expect(starter.landmarks.some(isArrival) || teleportDestinations(starter).some(isArrival)).toBe(false);

  const {level}=buildHydrology(data.water);
  for(const state of [fresh,saved]){
    expect(state.objects.filter(o=>o.templateId.startsWith("isengard-")).map(o=>o.id).sort())
      .toEqual(isengardSites.map(s=>s.id).sort());
    for(const {id,name,z} of arrivals){
      const position={x:-810,y:55,z};
      expect(state.landmarks.filter(m=>m.id===id)).toEqual([{id,name,position}]);
      const dest=teleportDestinations(state).find(d=>d.id===id)!;
      expect(dest).toMatchObject({name,lookX:-810,lookZ:990});
      // Force a second landing search with the normal spot occupied.
      const obstacle={...state.objects[0],id:"blocker",props:{},position,scale:{x:1,y:1,z:1}};
      for(const world of [state,{...state,objects:[...state.objects,obstacle]}]){
        const pose=resolveTeleport(dest,world);
        if(world===state)expect(pose).toEqual({...position,y:55.08,yaw:0});
        else expect(Math.hypot(pose.x-position.x,pose.z-z)).toBeGreaterThan(1);
        expect(dryTeleport(pose,world)).toBe(true);
        const local=isengardLocal(pose.x,pose.z);
        expect(pose.yaw).toBeCloseTo(Math.atan2(local.x,local.z));
        expect(Math.abs(local.x)).toBeLessThanOrEqual(4);
        expect(local.z).toBeGreaterThan(17);
        expect(Math.hypot(local.x,local.z)).toBeLessThan(87);
        for(const p of isengardPits)expect(Math.hypot(local.x-p.x,local.z-p.z)).toBeGreaterThan(p.radius+1);
        for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
          const x=pose.x+dx,z=pose.z+dz,ground=data.grid.elevation(x,z),water=level(x,z,0);
          expect(ground).toBe(55);
          expect(ground).toBeGreaterThan(water+.4);
          expect(supportHeight(x,z,pose.y,ground,water,world.objects)).toBe(ground);
        }
      }
    }
    const checkStable=()=>{
      const before=structuredClone(state);
      expect(seedMiddleEarth(state)).toBe(false);
      expect(state).toEqual(before);
    };
    checkStable();
    state.objects=state.objects.filter(o=>o.id!=="isengard-orthanc");
    for(const {id} of arrivals){
      state.landmarks=state.landmarks.filter(m=>m.id!==id);
      checkStable();
    }
  }
});

it("blends the grade into the bake and preserves the Isen, both banks, Helm’s Deep and the Shire",async()=>{
  const {grid:g,water}=await loadIsland(n=>readFile("public"+islandFolder+n));
  const raw=new HeightGrid(g.width,g.height,g.samples,g.size,g.min,g.max,g.sea);
  for(let i=0;i<72;i++){
    const a=i*Math.PI/36;
    const point=(r:number)=>isengardWorld({x:r*Math.sin(a),z:r*Math.cos(a)});
    for(let r=0;r<=172;r+=2){
      const {x,z}=point(r);
      expect(Number.isFinite(g.elevation(x,z))).toBe(true);
    }
    for(const r of [99.99,100,100.01,169.99,170,170.01]){
      const {x,z}=point(r);
      expect(g.elevation(x,z)).toBeCloseTo(r<110?55:raw.elevation(x,z),4);
    }
  }
  // Hydrology emits a left/right pair per river point before lake vertices.
  const banks=buildHydrology(water).geometry.attributes.position;
  let index=0,checked=0;
  for(const line of water.rivers)for(const p of line){
    const i=index;
    index+=2;
    if(Math.hypot(p.x+810,p.z-990)>350)continue;
    checked++;
    for(const {x,z} of [p,...[i,i+1].map(j=>({x:banks.getX(j),z:banks.getZ(j)}))])
      expect(g.elevation(x,z)).toBe(raw.elevation(x,z));
  }
  expect(checked).toBeGreaterThan(0);
  for(const [cx,cz,grade] of [[HELMS_X,HELMS_Z,helmsDeepHeight],[SHIRE_X,SHIRE_Z,shireHeight]] as const)
    for(let x=cx-60;x<=cx+60;x+=10)for(let z=cz-60;z<=cz+60;z+=10)
      expect(g.elevation(x,z)).toBe(grade(x,z,raw.elevation(x,z)));
});
