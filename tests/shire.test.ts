import { collapseField } from "../src/client/debris.ts";
import * as T from "three";
import { scenery, scenerySites, sceneryKind, portable, shireArrival } from "../src/shared/shire.ts";
import { applyPhysicalForce, readPhysics } from "../src/shared/physics.ts";
import { IslandTerrain } from "../src/client/islandTerrain.ts";
import { shireModel } from "../src/client/shireModels.ts";
import { sceneryRoot, ShireBatches } from "../src/client/shireScenery.ts";
import { SHIRE_BUDGET } from "../src/shared/xrPerf.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { BodyMotion } from "../src/client/bodyMotion.ts";

import { seedShire } from "../src/shared/shireSeed.ts";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { buildHydrology } from "../src/client/hydrology.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { installIsland, islandFolder, loadIsland } from "../src/shared/heightmap.ts";
import { bag, bridge, buildings, deckHeight, footpaths, walks, SHIRE_X, SHIRE_Z, WATER_Y, shirePosts } from "../src/shared/shire.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import { supportHeight } from "../src/shared/waterPhysics.ts";

it("installs the Shire once, preserves destruction and keeps Starter Island isolated",async()=>{
  const data=await loadIsland(name=>readFile("public"+islandFolder+name));
  installIsland(data);
  const db=createMemoryStore(),world=openWorld(db),lib=new WorldLibrary(db,world);
  lib.migrate();
  const starter=lib.preview("starter-island");
  const state=world.getState();
  expect(state.objects.filter(o=>o.templateId.startsWith("shire-"))).toHaveLength(buildings.length+scenerySites.length);
  for(const b of buildings){
    const o=world.objects.get(b.id)!;
    expect(world.templates.get(o.templateId)?.lod).toHaveLength(3);
    expect(o.props).toMatchObject({destructible:true,grabbable:false,hp:5});
    const {x,y,z}=o.position;
    expect(y).toBeCloseTo(b.y);
    if(b!==bridge)expect(y).toBeCloseTo(sampleHeight(x,z,state.biomeRules,new Map()));
  }
  const {level}=buildHydrology(data.water);
  for(const [x,z] of [[0,-62],[45,-62],[16,-55.54],[-32,-62]]){
    expect(level(x+SHIRE_X,z+SHIRE_Z,0)).toBeCloseTo(WATER_Y);
    expect(data.grid.elevation(x+SHIRE_X,z+SHIRE_Z)).toBeLessThan(WATER_Y);
  }
  for(const p of data.water.lakes.at(-1)!.rings[0])expect(data.grid.elevation(p.x,p.z)).toBeGreaterThan(WATER_Y);
  const span=world.objects.get(bridge.id)!;
  const {x,z}=span.position;
  let feet=15.4;
  for(let d=-8;d<=8;d+=.125){
    const bed=data.grid.elevation(x,z+d);
    feet=supportHeight(x,z+d,feet,bed,level(x,z+d,0),[span]);
    expect(feet).toBeCloseTo(WATER_Y+deckHeight(d));
  }
  // Trace the same splines the material paints, including both abutments.
  for(const path of [...walks,...footpaths]){
    const lane=new T.CatmullRomCurve3(path.map(([x,z])=>new T.Vector3(x+SHIRE_X,0,z+SHIRE_Z)));
    let last:T.Vector3|undefined;
    let y=Infinity;
    for(const p of lane.getSpacedPoints(Math.ceil(lane.getLength()*5))){
      const water=level(p.x,p.z,0);
      const next=supportHeight(p.x,p.z,y,data.grid.elevation(p.x,p.z),water,[span]);
      expect(next).toBeGreaterThan(water);
      if(last)expect(Math.abs(y-next)/last.distanceTo(p)).toBeLessThan(.62);
      y=next;last=p;
    }
  }
  const hit=world.applyForce(bridge.id,{kind:"blast",force:200});
  expect(hit.debris.length).toBeGreaterThan(0);
  expect(supportHeight(x,z,17,11.65,WATER_Y,[span])).toBeLessThan(WATER_Y);
  const house=world.objects.get(bag.id)!;
  for(const p of shirePosts(bag.id).slice(0,2)){
    world.applyForce(bag.id,{kind:"impact",force:35,point:{
      x:house.position.x-p.x*bag.scale,y:house.position.y+p.y*bag.scale,z:house.position.z-p.z*bag.scale
    }});
  }
  expect(house.props).toMatchObject({brokenPosts:3,destroyed:true});
  const legacy=structuredClone(state);
  legacy.landmarks=legacy.landmarks.filter(m=>!m.id.startsWith("shire-"));
  legacy.objects=[legacy.objects.find(o=>o.id===bag.id)!];
  legacy.objects[0].position.x+=20;
  expect(seedShire(legacy)).toBe(true);
  expect(legacy.objects[0].position.x).toBe(house.position.x+20);
  legacy.objects=legacy.objects.filter(o=>o.id!==bag.id);
  expect(seedShire(legacy)).toBe(false);
  expect(legacy.objects.some(o=>o.id===bag.id)).toBe(false);
  const home=lib.travel("starter-island",lib.activeId);
  expect(home.objects).toEqual(starter.objects);
  expect(home.templates.some(t=>t.id.startsWith("shire-"))).toBe(false);
  const saved=lib.travel("middle-earth",home.worldId!);
  expect(saved.objects).toHaveLength(state.objects.length);
  expect(world.objects.get(bag.id)?.props.destroyed).toBe(true);
  expect(world.objects.get(bridge.id)?.props.destroyed).toBe(true);
},15000);

it("grounds every village assembly, keeps the 72 m focus and budgets the spawn frustum",async()=>{
  const data=await loadIsland(name=>readFile("public"+islandFolder+name));
  installIsland(data);
  const db=createMemoryStore(),world=openWorld(db),lib=new WorldLibrary(db,world);
  lib.migrate();
  const {x,z,yaw,pitch}=shireArrival;
  const spawn=world.landmarks.get("spawn")!.position;
  expect(spawn).toEqual({x,y:data.grid.elevation(x,z),z});
  expect(walks.flat()).toContainEqual([x-SHIRE_X,z-SHIRE_Z]);
  const camera=new T.PerspectiveCamera(90,1,.25,data.grid.size*1.65);
  camera.position.set(x,spawn.y+1.62,z);
  camera.rotation.set(pitch,yaw,0,"YXZ");
  const view=data.landmarks.find(m=>m.name==="The Shire")!;
  expect(view.camera).toEqual(camera.position);
  expect(new T.Vector3().copy(view.lookAt!).sub(camera.position).normalize().dot(camera.getWorldDirection(new T.Vector3()))).toBeCloseTo(1,8);
  const village=new T.Group(),batches=new ShireBatches(),motion=new BodyMotion();
  expect(new Set(scenerySites.map(o=>o.kind))).toEqual(new Set(Object.keys(scenery)));
  for(const b of [...buildings,...scenerySites]){
    const object=world.objects.get(b.id)!;
    const p=object.position,kind=sceneryKind(object.templateId);
    expect(p.x).toBeCloseTo(SHIRE_X+b.x,8);
    expect(p.z).toBeCloseTo(SHIRE_Z+b.z,8);
    expect(p.y).toBeCloseTo(b===bridge?WATER_Y:data.grid.elevation(p.x,p.z),8);
    expect(object.props).toMatchObject({destructible:true,grabbable:kind?portable.has(kind):false,destroyed:false});
    const hit=applyPhysicalForce(structuredClone(object),{kind:"blast",force:200});
    expect(hit.destroyed).toBe(true);
    expect(hit.debris.length).toBeGreaterThan(0);
    expect(readPhysics(object).mass).toBeGreaterThan(0);
    expect(motion.active(object,spawn)).toBe(Math.hypot(p.x-x,p.z-z)<=72);
    const building=kind?null:shireModel(object.templateId);
    const root=building?.root??sceneryRoot(kind!);
    root.position.copy(p);root.quaternion.copy(object.rotation);root.scale.copy(object.scale);
    building?.tick(0,0,x,z);
    village.add(root);
  }
  batches.update(village.children,x,z,0,camera);
  village.add(batches.group);
  const scene=new T.Group(),terrain=new IslandTerrain(data.grid,new T.MeshBasicMaterial());
  terrain.update(x,z,new Map());
  const ocean=new T.Mesh(new T.PlaneGeometry(2400,2400,48,48));
  ocean.rotation.x=-Math.PI/2;ocean.scale.setScalar(data.grid.size/1200);
  scene.add(village,terrain.group,new T.Mesh(buildHydrology(data.water).geometry),ocean);
  const metrics={village:measureView(village,camera),landscapeAndVillage:measureView(scene,camera)};
  console.log("Shire spawn",spawn,metrics);
  for(const key of ["village","landscapeAndVillage"] as const){
    expect(metrics[key].triangles).toBeGreaterThan(10000);
    expect(metrics[key].triangles).toBeLessThanOrEqual(SHIRE_BUDGET[key].triangles);
    expect(metrics[key].calls).toBeLessThanOrEqual(SHIRE_BUDGET[key].calls);
  }
},15000);

it("upgrades a live Pass 1 catalog once, preserving edits, deletions and the next chosen world",async()=>{
  installIsland(await loadIsland(name=>readFile("public"+islandFolder+name)));
  function library(){
    const db=createMemoryStore(),world=openWorld(db);
    return {db,world,lib:new WorldLibrary(db,world)};
  }
  const old=library();
  old.lib.migrate();
  const built=old.world.addObject({templateId:"crate",name:"Player crate",position:{x:14,y:52,z:77}});
  old.lib.travel("starter-island",old.lib.activeId);
  const islandCrate=old.world.addObject({templateId:"crate",name:"Island crate",position:{x:3,y:26,z:27}});
  old.lib.saveActive();
  const catalog=old.lib.exportCatalog();
  catalog.defaultStartup="middle-earth-0.6.5";
  const row=catalog.worlds.find(w=>w.id==="middle-earth")!;
  const legacy=old.lib.preview(row.id);
  legacy.landmarks=legacy.landmarks.filter(m=>m.id!=="shire-gardens");
  legacy.landmarks.find(m=>m.id==="spawn")!.position={x:125,y:300,z:32};
  legacy.objects=legacy.objects.filter(o=>!sceneryKind(o.templateId) || o.id==="shire-party-tree");
  legacy.objects.find(o=>o.id==="shire-party-tree")!.templateId="oak-tree";
  legacy.objects.find(o=>o.id===bag.id)!.position.x+=5;
  legacy.templates=legacy.templates.filter(t=>!sceneryKind(t.id));
  row.payload=JSON.stringify(legacy);
  const {lib,world,db}=library();
  lib.importCatalog(catalog);
  lib.migrate();
  expect(lib.activeId).toBe("middle-earth");
  expect(world.landmarks.get("spawn")!.position).toMatchObject({x:shireArrival.x,z:shireArrival.z});
  expect(world.objects.get(built.id)!.position).toEqual(built.position);
  expect(world.objects.get(bag.id)!.position.x).toBe(SHIRE_X+bag.x+5);
  expect(world.objects.has("shire-oak")).toBe(false);
  expect(world.objects.get("shire-party-tree")!.templateId).toBe("shire-party-tree");
  const sign=scenerySites.find(b=>b.kind==="sign")!;
  expect(world.applyForce(sign.id,{kind:"blast",force:200}).debris.length).toBeGreaterThan(0);
  const home=lib.travel("starter-island",lib.activeId);
  expect(home.objects.find(o=>o.id===islandCrate.id)?.position).toEqual(islandCrate.position);
  expect(home.objects).toEqual(old.lib.preview("starter-island").objects);
  const reopened=new WorldLibrary(db,openWorld(db));
  reopened.migrate();
  expect(reopened.activeId).toBe("starter-island");
  const restored=library();
  restored.lib.importCatalog(reopened.exportCatalog());
  expect(restored.lib.openDefaultWorld()).toBe(false);
  restored.lib.travel("middle-earth",restored.lib.activeId);
  expect(restored.world.objects.get(sign.id)?.props.destroyed).toBe(true);
  expect(restored.world.objects.has("shire-oak")).toBe(false);
  expect(restored.world.objects.get(built.id)!.position).toEqual(built.position);
});

it("keeps hits, transforms and visible debris on individual objects across instanced LODs",()=>{
  const batches=new ShireBatches(),a=sceneryRoot("fence"),b=sceneryRoot("fence");
  a.userData.objectId="first";b.userData.objectId="second";
  b.position.x=4;
  const parts=collapseField(new T.Scene());
  const ray=new T.Raycaster(new T.Vector3(0,.29,3),new T.Vector3(0,0,-1));
  for(const [z,tier] of [[0,0],[26,1],[62,2],[120,-1],[0,0]]){
    batches.update([a,b],0,z,0);
    expect(a.userData.tier).toBe(tier);
    const active=batches.group.children.filter(o=>o.visible) as T.InstancedMesh[];
    expect(active.length>0).toBe(tier>=0);
    expect(active.every(mesh=>mesh.count===2)).toBe(true);
  }
  a.updateMatrixWorld();b.updateMatrixWorld();
  expect(ray.intersectObjects([a,b])[0].object.parent?.userData.objectId).toBe("first");
  parts.drop(a,0,{x:0,z:0});
  expect(parts.targets.length).toBeGreaterThan(0);
  expect(parts.targets.every(m=>m.material.visible)).toBe(true);
  parts.clear();
  b.position.x=8;
  batches.update([b],0,0,0);
  const matrix=new T.Matrix4();
  for(const mesh of batches.group.children as T.InstancedMesh[])if(mesh.visible){
    expect(mesh.count).toBe(1);
    mesh.getMatrixAt(0,matrix);
    expect(matrix.elements[12]).toBe(8);
  }
});

it("culls against both tracked eyes in the translated and turned XR rig",()=>{
  const rig=new T.Group(),batches=new ShireBatches();
  rig.position.set(-15,20,11);
  rig.rotation.y=Math.PI;
  const eyes=[-.032,.032].map(x=>{
    const eye=new T.PerspectiveCamera(90,1,.1,100);
    eye.position.set(x,1.62,0);
    eye.updateMatrix();
    return eye;
  });
  const camera=new T.ArrayCamera(eyes);
  const visible=sceneryRoot("bench"),behind=sceneryRoot("bench");
  visible.position.set(-15,20,18);
  behind.position.set(-15,20,4);
  batches.update([visible,behind],-15,11,1,camera,rig);
  const batch=batches.group.children[0] as T.InstancedMesh;
  expect(batch.count).toBe(1);
  const matrix=new T.Matrix4();
  batch.getMatrixAt(0,matrix);
  expect(matrix.elements[14]).toBe(18);
});
