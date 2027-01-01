import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { buildHydrology } from "../src/client/hydrology.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { HeightGrid, installIsland, loadIsland, type Island } from "../src/shared/heightmap.ts";
import { applyPhysicalForce, defaultPhysics } from "../src/shared/physics.ts";
import { arc, gates, gateSteps, minasTirithArrivals, minasTirithPosts, minasTirithSites, minasTirithWorld,
  MINAS_TIRITH_Y as Y, steps, tiers } from "../src/shared/minasTirith.ts";
import { seedMinasTirith } from "../src/shared/minasTirithSeed.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { blastDistance } from "../src/shared/structure.ts";
import { dryTeleport, resolveTeleport, teleportDestinations } from "../src/shared/teleport.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";
import { MINAS_TIRITH_BUDGET } from "../src/shared/xrPerf.ts";

let data:Island,state:WorldState;
beforeAll(async()=>{
  data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const local=(x:number,z:number)=>minasTirithWorld({x,z});
const assemblies=()=>minasTirithSites.map(s=>structuredClone(state.objects.find(o=>o.id===s.id)!));

it("includes all seven tiers, the prow, fountain and intact supports in each per-eye budget",()=>{
  const camera=new T.OrthographicCamera(-500,500,500,-500,.1,1000);
  camera.position.z=500;
  const roots=minasTirithSites.map(s=>{
    const root=catalogModel(s.id)!;
    return {root,tick:modelTicks.get(root)!};
  });
  for(const [d,tier] of [[189,"near"],[220,"mid"],[710,"far"],[4199,"far"]] as const){
    let calls=0,triangles=0;
    for(const {root,tick} of roots){
      tick(0,1,d,0);
      const cost=measureView(root,camera);
      expect(cost.calls).toBeGreaterThan(1);
      calls+=cost.calls;
      triangles+=cost.triangles;
    }
    expect(calls).toBeLessThanOrEqual(MINAS_TIRITH_BUDGET[tier].calls);
    expect(triangles).toBeLessThanOrEqual(MINAS_TIRITH_BUDGET[tier].triangles);
  }
  roots.forEach(({root,tick},i)=>{
    syncPosts(root,5);
    for(const d of [4200,700,200,0]){
      tick(0,0,d,0);
      expect(root.visible).toBe(d<4200);
      expect((root.children[0] as T.InstancedMesh).count).toBe(minasTirithPosts(minasTirithSites[i].id).length-2);
    }
  });
});

it("faces the Great Gate and White Tree from dry, flat, unobstructed decks",()=>{
  for(const a of minasTirithArrivals){
    const mark=state.landmarks.filter(m=>m.name===a.name);
    expect(mark).toHaveLength(1);
    const at=minasTirithWorld(a.at),look=minasTirithWorld(a.look);
    expect(mark[0]).toMatchObject({id:a.id,position:{...at,y:Y+a.at.y}});
    const destination=teleportDestinations(state).find(d=>d.id===a.id)!;
    expect(destination).toMatchObject({lookX:look.x,lookZ:look.z});
    const pose=resolveTeleport(destination,state);
    expect(pose).toMatchObject(at);
    expect(pose.y).toBeCloseTo(Y+a.at.y+.08);
    expect(pose.yaw).toBeCloseTo(Math.atan2(at.x-look.x,at.z-look.z));
    expect(dryTeleport(pose,state)).toBe(true);
    expect(data.grid.normal(at.x,at.z,{x:0,y:0,z:0}).y).toBeCloseTo(1);
    expect(blockedAtFortress(at.x,pose.y,at.z,state.objects)).toBe(false);
  }
});

it("targets rotated supports and removes the corresponding collision on collapse",()=>{
  assemblies().forEach((o,i)=>{
    expect(defaultPhysics(o.id,o.name)).toMatchObject({mass:480000,grabbable:false,flammable:false});
    const site=minasTirithSites[i];
    const yaw=.87+i;
    o.rotation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
    const points=minasTirithPosts(site.id).slice(0,3).map(p=>({
      x:o.position.x+p.x*Math.cos(yaw)+p.z*Math.sin(yaw),
      z:o.position.z+p.z*Math.cos(yaw)-p.x*Math.sin(yaw),y:Y+p.y
    }));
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
  expect(seedMinasTirith(saved)).toBe(false);
  saved.templates=saved.templates.filter(t=>!t.id.startsWith("minas-tirith-"));
  saved.objects=saved.objects.filter(o=>!o.id.startsWith("minas-tirith-"));
  saved.landmarks=saved.landmarks.filter(m=>!minasTirithArrivals.some(a=>a.id===m.id));
  const original=structuredClone(saved.objects);
  expect(seedMinasTirith(saved)).toBe(true);
  expect(saved.objects.slice(0,original.length)).toEqual(original);
  expect(saved.objects.length).toBe(original.length+3);
  saved.objects=saved.objects.filter(o=>o.id!=="minas-tirith-lower");
  saved.landmarks=saved.landmarks.filter(m=>!minasTirithArrivals.some(a=>a.id===m.id));
  expect(seedMinasTirith(saved)).toBe(false);
  expect(saved.objects.some(o=>o.id==="minas-tirith-lower")).toBe(false);
  expect(saved.landmarks.some(m=>m.name==="Minas Tirith")).toBe(false);
});

it("grades seven level shelves and preserves the Anduin bed and dry road",()=>{
  const g=data.grid,raw=new HeightGrid(g.width,g.height,g.samples,g.size,g.min,g.max,g.sea);
  const water=buildHydrology(data.water);
  for(const t of tiers)for(const a of [-1.3,-.6,0,.6,1.3]){
    const p=minasTirithWorld(arc(t.r-5,a));
    expect(g.elevation(p.x,p.z)).toBeCloseTo(Y+t.y-.06);
  }
  let wet=0;
  for(let z=-118;z<=118;z++)for(let x=0;x<=151;x++){
    const p=local(x,z),w=water.level(p.x,p.z,0);
    if(w>0){
      wet++;
      expect(g.elevation(p.x,p.z)).toBe(raw.elevation(p.x,p.z));
    }
    if(x>=105 && x<=121 && Math.abs(z)<=5){
      expect(w).toBe(0);
      expect(g.elevation(p.x,p.z)).toBeCloseTo(Y-.06);
    }
  }
  expect(wet).toBeGreaterThan(1000);
});

it("aligns rendered paving, open gates and stairs with support and wall collision",()=>{
  const objects=assemblies();
  const roots=minasTirithSites.map(site=>{
    const root=catalogModel(site.id)!;
    modelTicks.get(root)!(0,0,0,0);
    root.position.set(site.x,0,site.z);
    root.updateMatrixWorld(true);
    return root;
  });
  function walk(x:number,z:number,y:number){
    const p=local(x,z),h=data.grid.elevation(p.x,p.z);
    expect(h).toBeLessThanOrEqual(Y+y);
    expect(blockedAtFortress(p.x,Y+y-.2,p.z,objects),String([x,z])).toBe(false);
    expect(supportHeight(p.x,p.z,Y+y-.2,h,0,objects)).toBeCloseTo(Y+y,5);
    const ray=new T.Raycaster(new T.Vector3(x,y+1.7,z),new T.Vector3(0,-1,0));
    expect(ray.intersectObjects(roots)[0]?.point.y,String([x,z])).toBeCloseTo(y,1);
  }
  for(let x=94;x<=120;x+=.5)walk(x,0,0);
  for(const step of steps)walk(step.x,0,step.y);
  for(let x=28;x<36;x+=.5)walk(x,0,150);
  for(const gate of gates)for(const step of gateSteps){
    walk(gate.x+Math.cos(gate.yaw)*step.out,gate.z-Math.sin(gate.yaw)*step.out,gate.y+step.h);
  }
  for(const [from,to] of [
    [[119,1.7,0],[94,1.7,0]],[[119,1.7,0],[16,222,-14]],[[31,151.7,3],[16,222,-14]]
  ]){
    const eye=new T.Vector3(...from),direction=new T.Vector3(...to).sub(eye);
    const ray=new T.Raycaster(eye,direction.clone().normalize(),0,direction.length()-.2);
    expect(ray.intersectObjects(roots)).toHaveLength(0);
  }
  walk(31,3,150);
  walk(56,0,148);
  for(const t of tiers){
    const p=minasTirithWorld(arc(t.r,-.92));
    expect(blockedAtFortress(p.x,Y+t.y-2,p.z,objects)).toBe(true);
  }
  for(const [x,y,z] of [[80,65,0],[16,151,-14],[25,150,0],[105,0,6]]){
    const p=local(x,z);
    expect(blockedAtFortress(p.x,Y+y,p.z,objects)).toBe(true);
  }
  objects[1].props.destroyed=true;
  const p=local(56,0);
  expect(supportHeight(p.x,p.z,Y+148,Y+100,0,objects)).toBe(Y+100);
});
