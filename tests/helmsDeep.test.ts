import { HELMS_DEEP_BUDGET } from "../src/shared/xrPerf.ts";
import { seedMiddleEarth } from "../src/shared/middleEarthSeed.ts";
import { dryTeleport, resolveTeleport, teleportDestinations } from "../src/shared/teleport.ts";
import { SHIRE_X, SHIRE_Z, shireHeight } from "../src/shared/shire.ts";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { expect, it } from "vitest";
import { ShireLighting } from "../src/client/shireLighting.ts";
import { standard } from "../src/client/helmsStandards.ts";
import { helmsDeepModel } from "../src/client/helmsDeepModels.ts";
import { buildHydrology } from "../src/client/hydrology.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { installIsland, islandFolder, loadIsland } from "../src/shared/heightmap.ts";
import { HELMS_X, HELMS_Z, deepingWall, helmsDeepHeight, helmsPosts, helmsSites, helmsWorld, incline, paving } from "../src/shared/helmsDeep.ts";
import { applyPhysicalForce, readPhysics } from "../src/shared/physics.ts";
import type { WorldObject } from "../src/shared/schema.ts";
import { blastDistance } from "../src/shared/structure.ts";
import { supportHeight } from "../src/shared/waterPhysics.ts";

function placed(id:string,y:number):WorldObject{
  const site=helmsSites.find(s=>s.id===id)!;
  return {id,name:site.name,templateId:id,position:{...helmsWorld(site),y},
    rotation:{x:0,y:0,z:0,w:1},scale:{x:1,y:1,z:1},props:{},createdAt:"",updatedAt:""};
}

it("climbs from the dry approach and the rear gorge without lifting walkers in the culvert",async()=>{
  const data=await loadIsland(n=>readFile("public"+islandFolder+n));
  const {level}=buildHydrology(data.water);
  installIsland(data);
  const db=createMemoryStore(),world=openWorld(db),lib=new WorldLibrary(db,world);
  lib.migrate();
  const wall=world.objects.get("helms-wall")!,ramp=world.objects.get("helms-causeway")!;
  expect(wall.position.y).toBeCloseTo(489);
  expect(ramp.position.y).toBeCloseTo(451);
  const point={...helmsWorld({x:36,z:-7}),y:495};
  world.explode(point,[],ramp.id);
  expect(ramp.props).toMatchObject({hp:4,destroyed:false});
  const post=helmsPosts(wall.id)[3];
  world.explode(new T.Vector3().copy(wall.position).add(post));
  expect(wall.props.brokenPosts).toBe(8);
  function ground(u:number,v:number,feet:number){
    const {x,z}=helmsWorld({x:u,z:v});
    return supportHeight(x,z,feet,data.grid.elevation(x,z),level(x,z,0),[wall,ramp]);
  }
  let y=ground(36,-71,451);
  expect(y).toBeCloseTo(451);
  for(let i=0;i<=248;i++){
    y=ground(36,-68+i/4,y);
    expect(y).toBeCloseTo(451+paving+i/4*incline);
  }
  y=ground(-18,15,497);
  for(let z=14.5;z>=0;z-=.125){
    const next=ground(-18,z,y);
    expect(Math.abs(next-y)).toBeLessThan(.7);
    y=next;
  }
  for(let x=-32;x<22;x++)expect(ground(x,0,y)).toBeCloseTo(502);
  expect(ground(0,0,484)).toBeLessThan(485);
  wall.props.destroyed=ramp.props.destroyed=true;
  expect(ground(0,0,502)).toBeLessThan(485);
  expect(ground(36,-37,475)).toBeLessThan(467);
  expect(ground(-22,-101,436)).toBeLessThan(434);
});

it.each(helmsSites)("measures $id at all tiers and preserves damage through LOD changes",({id})=>{
  const {root,tick}=helmsDeepModel(id);
  const camera=new T.OrthographicCamera(-160,160,160,-160,.1,400);
  camera.position.z=200;
  const counts=[0,160,3000].map(d=>{
    tick(0,0,d,0);
    return measureView(root,camera);
  });
  if(id==="helms-causeway"){
    tick(0,0,0,0);
    root.updateMatrixWorld(true);
    for(const dz of [1.5,21.3,39.7,61.5]){
      const ray=new T.Raycaster(new T.Vector3(0,55,dz),new T.Vector3(0,-1,0));
      expect(ray.intersectObject(root)[0].point.y).toBeCloseTo(dz*incline+paving);
    }
  }
  expect(counts[0].triangles).toBeGreaterThan(counts[1].triangles);
  expect(counts[1].triangles).toBeGreaterThan(counts[2].triangles);
  expect(counts[2].triangles).toBeLessThan(1000);
  expect(counts[2].calls).toBe(2);
  expect(counts[0].calls).toBeLessThanOrEqual(6);
  tick(0,0,4300,0);
  expect(root.visible).toBe(false);
  const o=placed(id,450);
  expect(readPhysics(o)).toMatchObject({grabbable:false,material:"stone",maxHp:5});
  expect(applyPhysicalForce(o,{kind:"punch",force:10}).damage).toBe(0);
  const posts=helmsPosts(id);
  for(const i of [0,2,3]){
    const p=posts[i];
    const point={x:o.position.x+p.x,y:o.position.y+p.y,z:o.position.z+p.z};
    expect(blastDistance(o,point,100)).toBe(0);
    const result=applyPhysicalForce(o,{kind:"blast",point,area:true,force:82});
    if(!i){
      expect(result.destroyed).toBe(false);
      root.userData.syncPosts(o.props.brokenPosts);
      tick(0,0,0,0);
      expect(measureView(root,camera).triangles).toBe(counts[0].triangles-(id==="helms-caves"?20:12));
    }
  }
  expect(o.props.destroyed).toBe(true);
});

it("shares eight flickering lights, places them in root space and culls the fixtures",()=>{
  const models=helmsSites.map(({id,x,z})=>{
    const model=helmsDeepModel(id);
    model.root.position.set(x,0,z);
    model.tick(0,0,x,z);
    return model;
  });
  const roots=models.map(m=>m.root),lights=new ShireLighting();
  const eye=new T.Vector3(36,5,-8);
  function update(time:number,glow:number){
    lights.update(roots,eye,new T.Vector3(0,0,1),time,glow,{x:0,z:0},()=>-50);
  }
  function flags(){
    let count=0;
    for(const root of roots)root.traverseVisible(o=>{
      if(o instanceof T.Mesh && o.material===standard){
        const flex=o.geometry.getAttribute("flex");
        expect(Math.min(...flex.array)).toBeCloseTo(0);
        expect(Math.max(...flex.array)).toBeCloseTo(1);
        count++;
      }
    });
    return count;
  }
  expect(flags()).toBe(2);
  for(let frame=0;frame<20;frame++)update(frame/60,1);
  expect(lights.pools.count).toBe(0);
  expect(lights.pools.instanceColor?.count).toBe(lights.pools.instanceMatrix.count);
  expect(lights.halos.count).toBe(26);
  expect(lights.lights).toHaveLength(8);
  const first=lights.lights.find(l=>l.intensity>0 && Math.abs(l.position.z+7.4)<.2)??lights.lights.find(l=>l.intensity>0)??lights.lights[0],intensity=first.intensity;
  expect(lights.lights.some(l=>l.intensity>0 && Math.abs(l.position.z+7.4)<.25)).toBe(true);
  update(20/60+.12,1);
  expect(lights.lights.some(l=>l.intensity>0 && l.intensity!==intensity)).toBe(true);
  for(let frame=0;frame<24;frame++)update(1+frame/60,0);
  expect(roots.flatMap(r=>r.userData.shirePanes).every(p=>!p.visible)).toBe(true);
  expect(lights.lights.every(l=>l.intensity===0)).toBe(true);
  for(const m of models)m.tick(0,0,600,0);
  update(2,1);
  expect(flags()).toBe(0);
  expect(lights.group.visible).toBe(false);
});

it("leaves the cave throat open and the raised spans clear between piers",()=>{
  const cave=helmsDeepModel("helms-caves"),bridge=helmsDeepModel("helms-causeway");
  for(const {root,tick} of [cave,bridge]){
    tick(0,0,0,0);
    root.updateMatrixWorld(true);
  }
  for(const y of [1,3,4]){
    const ray=new T.Raycaster(new T.Vector3(0,y,-9),new T.Vector3(0,0,1));
    expect(ray.intersectObject(cave.root)[0].point.z).toBeGreaterThan(4);
  }
  for(const z of [15.5,25.83,36.17,46.5]){
    const ray=new T.Raycaster(new T.Vector3(-10,z*incline-5,z),new T.Vector3(1,0,0));
    expect(ray.intersectObject(bridge.root)).toHaveLength(0);
  }
});

it("preserves dry arrivals through catalog upgrade and respects deletions on reseed",async()=>{
  const data=await loadIsland(n=>readFile("public"+islandFolder+n));
  installIsland(data);
  const {level}=buildHydrology(data.water);
  const db=createMemoryStore(),lib=new WorldLibrary(db,openWorld(db));
  lib.migrate();
  const catalog=lib.exportCatalog(),row=catalog.worlds.find(w=>w.id==="middle-earth")!;
  const fresh=lib.preview(row.id),old=structuredClone(fresh);
  const arrivals=[
    {id:"helms-deep",name:"Helm's Deep",x:-1345,y:451,z:2274,target:[-1345,2339]},
    {id:"hornburg",name:"Hornburg",x:-1404,y:505.4,z:2375,target:[-1353,2356]}
  ];
  old.objects=old.objects.filter(o=>!o.templateId.startsWith("helms-"));
  old.templates=old.templates.filter(t=>!t.id.startsWith("helms-"));
  old.landmarks=old.landmarks.filter(m=>!arrivals.some(a=>a.id===m.id));
  row.payload=JSON.stringify(old);
  const store=createMemoryStore(),upgrade=new WorldLibrary(store,openWorld(store));
  upgrade.importCatalog(catalog);
  const saved=upgrade.preview(row.id);
  expect(saved.objects.filter(o=>!o.templateId.startsWith("helms-"))).toEqual(old.objects);
  expect(upgrade.preview("starter-island")).toEqual(lib.preview("starter-island"));
  const starter=upgrade.preview("starter-island");
  expect(seedMiddleEarth(starter)).toBe(false);
  expect(starter.objects.some(o=>o.templateId.startsWith("helms-"))).toBe(false);
  expect(teleportDestinations(starter).some(d=>arrivals.some(a=>a.id===d.id))).toBe(false);
  for(const state of [fresh,saved]){
    expect(state.objects.filter(o=>o.templateId.startsWith("helms-"))).toHaveLength(5);
    const structures=helmsSites.map(({id})=>{
      const {root,tick}=helmsDeepModel(id);
      root.position.copy(state.objects.find(o=>o.id===id)!.position);
      tick(0,0,root.position.x,root.position.z);
      root.updateMatrixWorld(true);
      return root;
    });
    for(const {id,name,x,y,z,target} of arrivals){
      expect(state.landmarks.filter(m=>m.id===id)).toEqual([{id,name,position:{x,y,z}}]);
      const dest=teleportDestinations(state).find(d=>d.id===id)!;
      expect(dest.name).toBe(name);
      const pose=resolveTeleport(dest,state);
      expect(pose.x).toBe(x);
      expect(pose.z).toBe(z);
      expect(pose.y).toBeCloseTo(y+.08);
      expect(pose.yaw).toBeCloseTo(Math.atan2(x-target[0],z-target[1]));
      expect(dryTeleport(pose,state)).toBe(true);
      // Include the full mesh footprint, beyond the object anchor safety radius.
      const down=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,100);
      for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
        down.ray.origin.set(x+dx,y+100,z+dz);
        expect(down.intersectObjects(structures)).toHaveLength(0);
        const ground=data.grid.elevation(x+dx,z+dz);
        expect(ground).toBeCloseTo(y);
        expect(ground).toBeGreaterThan(level(x+dx,z+dz,0)+.4);
      }
    }
    expect(seedMiddleEarth(state)).toBe(false);
    state.objects=state.objects.filter(o=>o.id!=="helms-wall");
    for(const {id} of arrivals){
      state.landmarks=state.landmarks.filter(m=>m.id!==id);
      const before=structuredClone(state);
      expect(seedMiddleEarth(state)).toBe(false);
      expect(state).toEqual(before);
    }
  }
});

it("feathers grading into the bake and preserves downhill water through the culvert",async()=>{
  const {grid,water}=await loadIsland(n=>readFile("public"+islandFolder+n));
  const {level}=buildHydrology(water);
  // The entire western end, including the merlons, terminates in rock.
  for(let z=-4;z<=2.5;z+=.25){
    expect(grid.elevation(HELMS_X+deepingWall.west,HELMS_Z+z)).toBeGreaterThan(deepingWall.y+deepingWall.height+1.5);
    for(let x=deepingWall.west;x<=-5.5;x+=.5)
      expect(grid.elevation(HELMS_X+x,HELMS_Z+z)).toBeGreaterThan(deepingWall.y-7);
  }
  for(let x=HELMS_X-83;x<=HELMS_X+83;x++){
    for(let z=2215;z<=2445;z++){
      if(!Number.isFinite(grid.elevation(x,z)))throw Error(`Invalid terrain at ${x},${z}`);
    }
    for(const z of [2215,2445]){
      expect(helmsDeepHeight(x,z,500)).toBe(500);
      expect(helmsDeepHeight(x,z+(z===2215?.01:-.01),500)).toBeCloseTo(500,3);
    }
  }
  for(const x of [HELMS_X-83,HELMS_X+83])for(let z=2215;z<=2445;z+=3)
    expect(helmsDeepHeight(x+Math.sign(HELMS_X-x)*.01,z,500)).toBe(500);
  let previous=Infinity;
  for(let z=HELMS_Z+6;z>=HELMS_Z-6;z-=.25){
    const surface=level(HELMS_X,z,0);
    expect(surface).toBeLessThan(previous);
    expect(surface-grid.elevation(HELMS_X,z)).toBeGreaterThan(1);
    previous=surface;
  }
  for(const [x,z] of [[SHIRE_X,SHIRE_Z],[SHIRE_X+6,SHIRE_Z+51],[SHIRE_X,SHIRE_Z-62]]){
    grid.shire=false;
    const raw=grid.elevation(x,z);
    grid.shire=true;
    expect(grid.elevation(x,z)).toBe(shireHeight(x,z,raw));
  }
});

it("keeps all five intact night models within the combined geometry budget",()=>{
  const camera=new T.OrthographicCamera(-160,160,160,-160,.1,400);
  camera.position.z=200;
  const models=helmsSites.map(s=>helmsDeepModel(s.id));
  for(const [tier,distance] of [["near",0],["mid",160],["far",3000]] as const){
    let calls=0,triangles=0;
    for(const {root,tick} of models){
      tick(0,0,distance,0);
      const view=measureView(root,camera);
      calls+=view.calls;
      triangles+=view.triangles;
    }
    expect(calls).toBeLessThanOrEqual(HELMS_DEEP_BUDGET[tier].calls);
    expect(triangles).toBeLessThanOrEqual(HELMS_DEEP_BUDGET[tier].triangles);
  }
});

it("keeps all six hanging standards at human scale on both visible tiers",()=>{
  for(const distance of [0,160]){
    let count=0;
    for(const id of ["helms-wall","helms-hornburg"]){
      const {root,tick}=helmsDeepModel(id);
      tick(0,0,distance,0);
      root.traverseVisible(mesh=>{
        if(!(mesh instanceof T.Mesh) || mesh.material!==standard)return;
        const {position,uv}=mesh.geometry.attributes;
        // Each merged cloth starts with its upper left corner.
        let bounds=new T.Box3();
        for(let i=0;i<position.count;i++){
          if(uv.getX(i)===0 && uv.getY(i)===1)bounds=new T.Box3();
          bounds.expandByPoint(new T.Vector3().fromBufferAttribute(position,i));
          if(uv.getX(i)===1 && uv.getY(i)===0){
            const size=bounds.getSize(new T.Vector3());
            expect(size.x).toBeGreaterThanOrEqual(1.2);
            expect(size.x).toBeLessThanOrEqual(2);
            expect(size.y).toBeGreaterThanOrEqual(3);
            expect(size.y).toBeLessThanOrEqual(4);
            count++;
          }
        }
      });
    }
    expect(count).toBe(6);
  }
});

it("keeps the Dike low and both crossings open",async()=>{
  const data=await loadIsland(n=>readFile("public"+islandFolder+n));
  installIsland(data);
  const {root,tick}=helmsDeepModel("helms-dike");
  root.position.set(-22,436,-96);
  const bank=placed("helms-dike",436);
  function lift(x:number,dz:number){
    const wx=HELMS_X+x,wz=HELMS_Z-96+dz;
    const floor=data.grid.elevation(wx,wz);
    return supportHeight(wx,wz,floor,floor,-Infinity,[bank])-floor;
  }
  for(const x of [5,10,16,31,36,41])expect(lift(x,0)).toBe(0);
  expect(lift(-22,-7)).toBeGreaterThan(.5);
  expect(lift(-22,-14)).toBe(0);
  for(const x of [3,19,28,44])expect(lift(x,0)).toBeLessThan(.7);
  for(const distance of [0,160,3000]){
    tick(0,0,distance-22,-96);
    root.updateMatrixWorld(true);
    const down=(x:number)=>new T.Raycaster(new T.Vector3(x,470,-96),new T.Vector3(0,-1,0)).intersectObject(root);
    for(const x of [10,11,12,34,36,38])expect(down(x)).toHaveLength(0);
    for(const x of [-34,-22,-8,23,49]){
      const grade=data.grid.elevation(HELMS_X+x,HELMS_Z-96);
      const crest=down(x)[0].point.y-grade;
      expect(crest).toBeGreaterThan(1.5);
      expect(crest).toBeLessThan(5);
      if(!distance)expect(Math.abs(crest-lift(x,0))).toBeLessThan(.15);
    }
  }
  bank.props.destroyed=true;
  expect(lift(-22,0)).toBe(0);
});
