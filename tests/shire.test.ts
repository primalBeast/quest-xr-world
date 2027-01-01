import { ShireGandalf } from "../src/client/shireGandalf.ts";
import { SHIRE_HOBBITS } from "../src/shared/shireHobbits.ts";
import { ShireHobbits } from "../src/client/shireHobbits.ts";
import { nightGlow, ShireLighting } from "../src/client/shireLighting.ts";
import { ShireLawn } from "../src/client/shireLawn.ts";
import { collapseField } from "../src/client/debris.ts";
import * as T from "three";
import { scenery, scenerySites, sceneryKind, portable, shireArrival } from "../src/shared/shire.ts";
import { applyPhysicalForce, readPhysics } from "../src/shared/physics.ts";
import { IslandTerrain } from "../src/client/islandTerrain.ts";
import { shireModel } from "../src/client/shireModels.ts";
import { sceneryModel, sceneryRoot, ShireBatches } from "../src/client/shireScenery.ts";
import { SHIRE_BUDGET } from "../src/shared/xrPerf.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { BodyMotion } from "../src/client/bodyMotion.ts";

import { seedShire } from "../src/shared/shireSeed.ts";
import { readFile, readdir, stat } from "node:fs/promises";
import { expect, it } from "vitest";
import { buildHydrology } from "../src/client/hydrology.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { installIsland, islandFolder, loadIsland } from "../src/shared/heightmap.ts";
import { bag, inn, mill, bridge, buildings, deckHeight, footpaths, walks, SHIRE_X, SHIRE_Z, WATER_Y, shirePosts } from "../src/shared/shire.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import { supportHeight } from "../src/shared/waterPhysics.ts";

it("installs the Shire once, preserves destruction and keeps Starter Island isolated",async()=>{
  const data=await loadIsland(name=>readFile("public"+islandFolder+name));
  installIsland(data);
  const db=createMemoryStore(),world=openWorld(db),lib=new WorldLibrary(db,world);
  lib.migrate();
  const starter=lib.preview("starter-island");
  const state=world.getState();
  const residents=state.objects.filter(o=>o.templateId==="shire-hobbit");
  expect(residents).toHaveLength(26);
  expect(state.objects.filter(o=>o.templateId.startsWith("shire-") && o.templateId!=="shire-hobbit" && o.templateId!=="shire-gandalf")).toHaveLength(buildings.length+scenerySites.length);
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
    root.userData.objectId=object.id;
    root.position.copy(p);root.quaternion.copy(object.rotation);root.scale.copy(object.scale);
    building?.tick(0,0,x,z);
    village.add(root);
  }
  batches.update(village.children,x,z,0,camera);
  const lawn=new ShireLawn();
  lawn.update(x,z,(a,b)=>data.grid.elevation(a,b));
  expect(lawn.mesh.count).toBeGreaterThan(2500);
  village.add(batches.group,lawn.mesh);
  const scene=new T.Group(),terrain=new IslandTerrain(data.grid,new T.MeshBasicMaterial());
  terrain.update(x,z,new Map());
  const ocean=new T.Mesh(new T.PlaneGeometry(2400,2400,48,48));
  ocean.rotation.x=-Math.PI/2;ocean.scale.setScalar(data.grid.size/1200);
  scene.add(village,terrain.group,new T.Mesh(buildHydrology(data.water).geometry),ocean);
  const lighting=new ShireLighting();
  village.add(lighting.group);
  const residents=new ShireHobbits();
  const objects=world.getState().objects;
  for(const o of objects.filter(o=>o.templateId==="shire-hobbit"))
    expect(motion.active(o,spawn)).toBe(Math.hypot(o.position.x-x,o.position.z-z)<=72);
  const anchor=objects.find(o=>o.templateId==="shire-hobbit")!;
  expect(motion.active(anchor,{x:anchor.position.x+72,z:anchor.position.z})).toBe(true);
  expect(motion.active(anchor,{x:anchor.position.x+72.01,z:anchor.position.z})).toBe(false);
  const gandalf=new ShireGandalf(residents);
  village.add(residents.group,gandalf.group);
  const ground=(x:number,z:number)=>data.grid.elevation(x,z);
  const forward=camera.getWorldDirection(new T.Vector3());
  for(const sun of [25,-15]){
    for(let frame=0;frame<24;frame++)
      lighting.update(village.children,camera.position,forward,1+frame/60,nightGlow(sun),{x:0,z:0},(x,z)=>data.grid.elevation(x,z));
    expect(lighting.group.visible).toBe(sun<0);
    if(sun<0){
      expect(lighting.halos.count).toBeGreaterThan(80);
      expect(lighting.pools.count).toBeGreaterThan(80);
      expect(lighting.lights.every(l=>l.intensity>0)).toBe(true);
      expect(village.children.find(r=>r.userData.objectId==="shire-bag-gate-left")?.userData.shirePanes).toHaveLength(1);
    }
    // Cold arrivals start at the saved anchors even after dark.
    residents.sync(objects);
    gandalf.sync(objects);
    const tick=()=>{
      residents.update(.1,sun,camera.position,ground,camera,{x:0,z:0});
      gandalf.update(.1,sun,camera.position,ground,camera,{x:0,z:0});
    };
    const measure=()=>({
      hobbits:measureView(residents.group,camera),
      gandalf:measureView(gandalf.group,camera),
      village:measureView(village,camera),
      landscapeAndVillage:measureView(scene,camera)
    });
    tick();
    const arrival=measure();
    expect(arrival.hobbits.calls).toBeGreaterThan(0);
    // Only residents move in this fixed camera and lighting setup. Count their
    // independent maxima without traversing the entire landscape every frame.
    const peak={...arrival.hobbits},combined={calls:0,triangles:0};
    for(let i=0;i<(sun>0?1200:2600);i++){
      tick();
      const m=measureView(residents.group,camera);
      const g=measureView(gandalf.group,camera);
      combined.calls=Math.max(combined.calls,m.calls+g.calls);
      combined.triangles=Math.max(combined.triangles,m.triangles+g.triangles);
      peak.calls=Math.max(peak.calls,m.calls);
      peak.triangles=Math.max(peak.triangles,m.triangles);
    }
    console.log("Shire spawn",sun,arrival,"resident maxima",peak);
    expect(peak.triangles).toBeLessThanOrEqual(45000);
    expect(peak.calls).toBeLessThanOrEqual(25);
    for(const key of ["village","landscapeAndVillage"] as const){
      expect(arrival[key].triangles).toBeGreaterThan(10000);
      for(const unit of ["triangles","calls"] as const){
        const fixed=arrival[key][unit]-arrival.hobbits[unit]-arrival.gandalf[unit];
        expect(fixed+Math.max(combined[unit],arrival.hobbits[unit]+arrival.gandalf[unit])).toBeLessThanOrEqual(SHIRE_BUDGET[key][unit]);
      }
    }
    if(sun<0){
      const settled=measure();
      console.log("Shire after nightfall",settled);
      expect(settled.hobbits.calls).toBe(0); // Inn is behind the arrival camera.
      camera.lookAt(SHIRE_X+inn.x,inn.y+1,SHIRE_Z+inn.z+7);
      tick();
      expect(measureView(residents.group,camera).calls).toBe(4);
    }
    residents.sync([]);
    gandalf.sync([]);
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

it("keeps Shire finishes usable without a DOM and separates emissive batches",()=>{
  for(const b of buildings){
    const {root,tick}=shireModel(b.id);
    tick(0,0,0,0);
    const surfaces=new Set<string>();
    root.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      const name=o.material.name;
      surfaces.add(name);
      if(name==="shire-glass")expect(o.userData.shireEmissive).toBe("window");
      if(name==="shire-lantern")expect(o.userData.shireEmissive).toBe("lantern");
      expect(o.geometry.attributes.uv.array.every(Number.isFinite)).toBe(true);
    });
    expect(surfaces.has("shire-stone")).toBe(true);
    if(b===bridge){
      expect(surfaces.has("shire-moss")).toBe(true);
      continue;
    }
    expect(surfaces.has("shire-glass")).toBe(true);
    if(b===inn){
      expect(surfaces.has("shire-thatch")).toBe(true);
      expect(surfaces.has("shire-lantern")).toBe(true);
    }else if(b===mill){
      expect(surfaces.has("shire-slate")).toBe(true);
      const foam=root.getObjectByName("foam")!;
      const before=foam.children[0].position.clone();
      tick(.1,.1,0,0);
      expect(foam.children[0].position.equals(before)).toBe(false);
      expect(foam.position.y+b.y).toBeCloseTo(WATER_Y);
    }else{
      expect(surfaces.has("shire-painted_wood")).toBe(true);
      expect(surfaces.has("shire-grass")).toBe(true);
    }
  }
});

it("keeps the crowns and hedges cut out across all three scenery tiers",()=>{
  for(const kind of ["party-tree","oak-tree","fruit-tree","blossom-tree","willow-tree","hedge","flowers"] as const){
    for(const lod of [0,1,2]){
      const parts=sceneryModel(kind,lod).children as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[];
      const leaves=parts.find(m=>m.material.name==="shire-foliage")!;
      expect(leaves.material.alphaTest).toBeGreaterThan(0);
      expect(leaves.material.side).toBe(T.DoubleSide);
      expect(leaves.geometry.attributes.flex.array.some(n=>n>0)).toBe(true);
      expect(leaves.geometry.attributes.uv.array.every(n=>n>=0 && n<=1)).toBe(true);
      const wood=parts.filter(m=>m!==leaves);
      expect(wood.every(m=>m.material.name==="shire-bark")).toBe(true);
      if(kind.endsWith("tree"))expect(wood).toHaveLength(1);
    }
  }
});

it("preserves lantern pane tags when batching and keeps the laundry flexible",()=>{
  const lamp=sceneryRoot("lantern"),batches=new ShireBatches();
  for(const z of [0,32,70]){
    batches.update([lamp],0,z,1);
    const panes=batches.group.children.filter(o=>o.visible && o.userData.shireEmissive==="lantern");
    expect(panes).toHaveLength(1);
    expect((panes[0] as T.InstancedMesh).count).toBe(1);
    expect(batches.group.children.some(o=>o instanceof T.Light)).toBe(false);
  }
  const cloth=sceneryModel("laundry",0).children.find(o=>o instanceof T.Mesh && o.geometry.attributes.flex) as T.Mesh;
  const flex=cloth.geometry.attributes.flex.array;
  expect(Math.min(...flex)).toBe(0);
  expect(Math.max(...flex)).toBeGreaterThan(.06);
});

it("anchors one lawn batch to world samples, skips the lane and refreshes after edits",()=>{
  const lawn=new ShireLawn(),{x,z}=shireArrival;
  lawn.update(x,z,()=>20);
  const m=lawn.mesh,matrix=new T.Matrix4();
  expect(m.geometry.index!.count).toBe(12);
  const first=m.instanceMatrix.array.slice(0,m.count*16);
  for(let i=0;i<m.count;i++){
    m.getMatrixAt(i,matrix);
    expect(Math.hypot(matrix.elements[12]+SHIRE_X-x,matrix.elements[14]+SHIRE_Z-z)).toBeGreaterThan(1);
  }
  lawn.update(x+8,z,()=>20);
  lawn.update(x,z,()=>20);
  expect(m.instanceMatrix.array.slice(0,m.count*16)).toEqual(first);
  lawn.update(x,z,()=>21,true);
  m.getMatrixAt(0,matrix);
  expect(matrix.elements[13]).toBe(21);
  lawn.update(x,z,()=>WATER_Y-1,true);
  expect(m.visible).toBe(false);
  lawn.update(0,0,()=>20);
  expect(m.count).toBe(0);
});

it("ships eleven credited CC0 WebP sets under 3 MiB",async()=>{
  const folder="public/textures/shire/";
  const credits=await readFile(folder+"CREDITS.md","utf8");
  expect(credits).toContain("CC0");
  for(const set of ["grass","dirt","brick","stone","wood","painted_wood","bark","moss","plaster","thatch","slate"]){
    expect(credits).toContain(set+"_*");
    for(const suffix of ["albedo","normal","rough"]){
      const file=await readFile(folder+set+"_"+suffix+".webp");
      expect(file.toString("ascii",8,12)).toBe("WEBP");
    }
  }
  let total=0;
  for(const name of await readdir(folder))total+=(await stat(folder+name)).size;
  expect(total).toBeLessThan(3*1024*1024);
});

it("fades warm lighting smoothly across twilight",()=>{
  expect([45,6,3.5,1,-1.5,-4,-30].map(nightGlow)).toEqual([0,0,.15625,.5,.84375,1,1]);
});

it("reuses nearby shadowless lamps, follows moved sources and extinguishes at dawn",()=>{
  const lighting=new ShireLighting(),batches=new ShireBatches();
  const lamps=Array.from({length:12},(_,i)=>{
    const lamp=sceneryRoot("lantern");
    lamp.position.x=i*3;
    return lamp;
  });
  batches.update(lamps,0,0,0);
  const eye=new T.Vector3(),forward=new T.Vector3(1,0,0);
  const update=(time:number,sun=-6)=>lighting.update(lamps,eye,forward,time,nightGlow(sun),{x:0,z:0},()=>0);
  for(let frame=0;frame<40;frame++)update(frame/60);
  const lights=lighting.group.children.filter(l=>l instanceof T.PointLight);
  expect(lights.length).toBeGreaterThanOrEqual(6);
  expect(lights.length).toBeLessThanOrEqual(8);
  expect(lights.every(l=>!l.castShadow && l.decay===2 && l.distance>=18 && l.distance<=26)).toBe(true);
  expect(lighting.halos.count).toBe(12);
  expect(lighting.pools.count).toBe(12);
  const first=lights.find(l=>Math.abs(l.position.x-.49)<.01)??lights[0],brightness=first.intensity;
  expect(first.position.x).toBeCloseTo(.49);
  update(41/60);
  expect(first.intensity).not.toBe(brightness);
  expect(Math.abs(first.intensity-brightness)).toBeLessThan(brightness*.08);
  eye.x=33;
  for(let frame=0;frame<30;frame++)update(.8+frame/60);
  expect(lights.some(l=>Math.abs(l.position.x-33.49)<.02)).toBe(true);
  lamps[11].position.x=36;
  for(let frame=0;frame<30;frame++)update(1.4+frame/60);
  expect(lights.some(l=>Math.abs(l.position.x-30.49)<.02 || Math.abs(l.position.x-36.49)<.02)).toBe(true);
  lamps[10].visible=false;
  update(2);
  expect(lighting.halos.count).toBe(11);
  for(let frame=0;frame<30;frame++)update(2.1+frame/60,6);
  expect(lights.every(l=>l.intensity===0)).toBe(true);
  expect(lighting.group.visible).toBe(false);
  expect(lamps[0].userData.shirePanes[0].material.emissiveIntensity).toBeLessThan(.1);
});

it("persists a single roster across catalog upgrade and reopen without touching Starter Island",async()=>{
  installIsland(await loadIsland(name=>readFile("public"+islandFolder+name)));
  const source=createMemoryStore(),lib=new WorldLibrary(source,openWorld(source));
  lib.migrate();
  const catalog=lib.exportCatalog();
  const starter=catalog.worlds.find(w=>w.id==="starter-island")!;
  const row=catalog.worlds.find(w=>w.id==="middle-earth")!;
  // Reconstruct the last garden release, before the resident marker existed.
  const old=lib.preview(row.id);
  old.objects=old.objects.filter(o=>o.templateId!=="shire-hobbit" && o.id!==mill.id);
  old.templates=old.templates.filter(t=>t.id!=="shire-hobbit");
  old.landmarks=old.landmarks.filter(m=>m.id!=="shire-hobbits");
  old.objects.find(o=>o.id===bag.id)!.position.x+=1.25;
  row.payload=JSON.stringify(old);
  const db=createMemoryStore(),upgrade=new WorldLibrary(db,openWorld(db));
  upgrade.importCatalog(catalog);
  const saved=upgrade.preview(row.id);
  expect(saved.objects.filter(o=>o.templateId!=="shire-hobbit")).toEqual(old.objects);
  const roster=saved.objects.filter(o=>o.templateId==="shire-hobbit");
  expect(roster).toHaveLength(26);
  SHIRE_HOBBITS.forEach(({id,name,seed},i)=>{
    expect(roster[i]).toMatchObject({id:"shire-"+id,name,props:{hobbitIndex:i,hobbitSeed:seed}});
  });
  const world=openWorld(db),reopened=new WorldLibrary(db,world);
  reopened.migrate();
  reopened.migrate();
  expect(reopened.preview(row.id)).toEqual(saved);
  expect(world.getState().objects.filter(o=>o.templateId==="shire-hobbit")).toMatchObject(roster);
  expect(reopened.exportCatalog().worlds.find(w=>w.id===starter.id)).toEqual(starter);
});
