import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, test } from "vitest";
import { MordorOrcs } from "../src/client/mordorOrcs.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { installIsland, islandFolder, loadIsland } from "../src/shared/heightmap.ts";
import { seedMordorOrcs } from "../src/shared/middleEarthSeed.ts";
import { isOrcWalkable, MORDOR_ORCS, ORC_TEMPLATE_ID } from "../src/shared/mordorOrcs.ts";
import { applyPhysicalForce } from "../src/shared/physics.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { teleportDestinations } from "../src/shared/teleport.ts";
import { MORDOR_ORC_BUDGET } from "../src/shared/xrPerf.ts";

let state:WorldState,height:(x:number,z:number)=>number;
const orcs=()=>structuredClone(state.objects.filter(o=>o.templateId===ORC_TEMPLATE_ID));
beforeAll(async()=>{
  const data=await loadIsland(name=>readFile("public"+islandFolder+name));
  installIsland(data);
  height=(x,z)=>data.grid.elevation(x,z);
  const db=createMemoryStore(),world=openWorld(db);
  const library=new WorldLibrary(db,world);
  library.migrate();
  state=world.getState();
  const starter=library.travel("starter-island",library.activeId);
  expect(starter.templates.some(t=>t.id===ORC_TEMPLATE_ID)).toBe(false);
});

test("migrates a partial roster once, preserving transfers, edits and deletions",()=>{
  const roster=orcs();
  expect(roster.filter(o=>o.id.startsWith("mordor-orc-"))).toHaveLength(12);
  expect(roster.filter(o=>o.id.startsWith("field-orc-"))).toHaveLength(33);
  for(const [i,o] of roster.filter(o=>o.id.startsWith("mordor-orc-")).entries()){
    expect(o).toMatchObject({id:"mordor-orc-"+i,name:MORDOR_ORCS[i].name,
      props:{starter:true,orcIndex:i,orcSeed:MORDOR_ORCS[i].seed}});
    const {x,y,z}=o.position;
    expect(y).toBe(height(x,z));
    expect(isOrcWalkable(x,z,height)).toBe(true);
  }
  const old=structuredClone(state);
  old.landmarks=old.landmarks.filter(m=>m.id!=="mordor-orcs");
  old.objects=old.objects.filter(o=>o.templateId!==ORC_TEMPLATE_ID);
  old.portalAway=[roster[1].id];
  roster[0].position.x++;
  old.objects.push(roster[0]);
  const before=structuredClone(old.objects);
  const full=structuredClone(old);
  while(full.objects.length<3991)full.objects.push(roster[0]);
  expect(seedMordorOrcs(full)).toBe(false);
  expect(seedMordorOrcs(old)).toBe(true);
  expect(old.objects.slice(0,before.length)).toEqual(before);
  expect(old.objects.some(o=>o.id===roster[1].id)).toBe(false);
  expect(old.objects.length).toBe(before.length+10);
  old.objects.pop();
  expect(seedMordorOrcs(old)).toBe(false);
  expect(old.objects.length).toBe(before.length+9);
  const items=teleportDestinations({...old,landmarks:old.landmarks.filter(m=>m.id==="mordor-orcs"),objects:roster});
  expect(items.some(i=>i.id.includes("mordor-orc"))).toBe(false);
});

test("every force leaves full health, no debris and no fire",()=>{
  const o=orcs()[0];
  for(const kind of ["impact","punch","kick","throw","blast","slash","heat","crush","torch","burnout"] as const){
    const hit=applyPhysicalForce(o,{kind,force:500});
    expect(hit).toMatchObject({damage:0,destroyed:false,debris:[],body:{
      destructible:false,flammable:false,burning:false,crush:0,hp:hit.body.maxHp}});
  }
});

test("night patrols stay grounded and detour around an edited water barrier",()=>{
  const sim=new MordorOrcs(),o=orcs()[0];
  sim.sync([o]);
  const origin=MORDOR_ORCS[0].camp;
  const camera=new T.PerspectiveCamera(70,1,.1,200);
  const eye=new T.Vector3(20,11,0);
  const terrain=(x:number,z:number)=>Math.abs(x-origin.x+30)<2 && Math.abs(z-origin.z)<5?0:10;
  const root=sim.root(o.id)!;
  for(let i=0;i<500;i++){
    sim.update(.1,-15,eye,terrain,camera,origin);
    const {x,y,z}=root.position;
    expect(isOrcWalkable(x+origin.x,z+origin.z,terrain)).toBe(true);
    expect(y).toBe(10);
  }
  expect(root.position.x).toBeLessThan(-50);
  expect(o.position).toEqual(orcs()[0].position);
  const last=root.position.clone();
  sim.update(.1,10,eye.set(400,11,0),terrain,camera,origin);
  expect(root.visible).toBe(false);
  expect(root.position).toEqual(last);
  sim.sync([]);
  expect(sim.group.children).toHaveLength(0);
});

test("close approach, grab and blast use live poses and resume without moving the save",()=>{
  const sim=new MordorOrcs(),o=orcs()[1];
  sim.sync([o]);
  const origin=o.position,camera=new T.PerspectiveCamera(80,1,.1,200);
  const eye=new T.Vector3(0,11.6,3);
  const root=sim.root(o.id)!;
  function frame(grab=false){
    camera.position.copy(eye);
    camera.lookAt(0,11,0);
    sim.update(.1,10,eye,()=>10,camera,origin,()=>grab);
  }
  frame();
  expect(root.position.z).toBeLessThan(0);
  expect(root.getObjectByName(o.name)?.visible).toBe(true);
  root.position.set(1,12,0);
  frame(true);
  expect(root.position.y).toBe(12);
  frame();
  expect(root.position.y).toBe(10);
  eye.z=16;
  sim.explode({x:origin.x,y:10,z:origin.z},o.id,origin);
  frame();
  expect(root.position.x).toBeGreaterThan(1);
  for(let i=0;i<65;i++)frame();
  expect(root.getObjectByName("forge-prop")?.visible).toBe(true);
  expect(o).toEqual(orcs()[1]);
});

test("all three bands in one view fit the triangle and submission limits",()=>{
  const sim=new MordorOrcs(),group=orcs(),origin=MORDOR_ORCS[0].camp;
  group.forEach((o,i)=>o.position={x:origin.x+i%4-1.5,y:10,z:origin.z-Math.floor(i/4)-3});
  sim.sync(group);
  const camera=new T.PerspectiveCamera(90,1,.1,200);
  camera.position.set(0,11.5,0);
  sim.update(.1,10,camera.position,()=>10,camera,origin);
  const view=measureView(sim.group,camera);
  expect(sim.group.children.filter(r=>r.visible)).toHaveLength(12);
  expect(view.calls).toBeGreaterThanOrEqual(12);
  expect(view.calls).toBeLessThanOrEqual(MORDOR_ORC_BUDGET.calls);
  expect(view.triangles).toBeLessThanOrEqual(MORDOR_ORC_BUDGET.triangles);
});

test("the drummer stays at camp by day and marches at night on the actual heightmap",()=>{
  const sim=new MordorOrcs(),o=orcs()[7],origin=o.position;
  sim.sync([o]);
  const root=sim.root(o.id)!,camera=new T.PerspectiveCamera(90,1,.1,200);
  const eye=new T.Vector3(0,origin.y+1.6,22);
  camera.position.copy(eye);
  camera.lookAt(0,origin.y,0);
  for(let i=0;i<150;i++)sim.update(.1,25,eye,height,camera,origin);
  expect(root.position.x).toBe(0);
  expect(root.position.z).toBe(0);
  for(let i=0;i<180;i++){
    sim.update(.1,-15,eye,height,camera,origin);
    const {x,y,z}=root.position;
    expect(isOrcWalkable(origin.x+x,origin.z+z,height)).toBe(true);
    expect(y).toBe(height(origin.x+x,origin.z+z));
  }
  expect(root.getObjectByName("march-prop")?.visible).toBe(true);
  expect(root.position.x).toBeGreaterThan(3);
});

test("switches tiers, hides beyond range and culls the rear frustum",()=>{
  const sim=new MordorOrcs(),o=orcs()[1],origin=o.position;
  sim.sync([o]);
  const root=sim.root(o.id)!,camera=new T.PerspectiveCamera(75,1,.1,250);
  for(const [tier,z] of [6,25,70,145,-10].entries()){
    camera.position.set(0,11.5,z);
    sim.update(.1,20,camera.position,()=>10,camera,origin);
    expect(root.visible).toBe(tier<3);
    if(tier<3)expect(root.getObjectByName("orc-1-lod"+tier)?.visible).toBe(true);
  }
});

test("brawlers meet without stacking, then separate and resume their duties",()=>{
  const sim=new MordorOrcs(),pair=orcs().slice(9,11),origin=MORDOR_ORCS[9].camp;
  sim.sync(pair);
  const camera=new T.PerspectiveCamera(90,1,.1,200);
  camera.position.set(0,11.5,16);
  const [a,b]=pair.map(o=>sim.root(o.id)!);
  let closest=Infinity;
  for(let i=0;i<130;i++){
    sim.update(.1,20,camera.position,()=>10,camera,origin);
    closest=Math.min(closest,a.position.distanceTo(b.position));
  }
  expect(closest).toBeGreaterThanOrEqual(.95);
  expect(closest).toBeLessThan(1.16);
  expect(a.position.distanceTo(b.position)).toBeGreaterThan(2);
});
