import {readFile} from "node:fs/promises";
import {beforeAll,expect,it} from "vitest";
import * as T from "three";
import {installIsland,islandFolder,loadIsland} from "../src/shared/heightmap.ts";
import {SHIRE_X,SHIRE_Z,STREAM_Z,bag,bridge,inn,deckHeight,scenerySites} from "../src/shared/shire.ts";
import {GANDALF_ID as id,GANDALF_TEMPLATE_ID as template,gandalfPlaces as places} from "../src/shared/shireGandalf.ts";
import {dry,drySegment,onDeck,type Height} from "../src/shared/shireFooting.ts";
import {seedMiddleEarth} from "../src/shared/middleEarthSeed.ts";
import {applyPhysicalForce} from "../src/shared/physics.ts";
import type {WorldState} from "../src/shared/schema.ts";
import {createMemoryStore} from "../src/server/store.ts";
import {WorldLibrary} from "../src/server/library.ts";
import {openWorld} from "../src/server/world.ts";
import {measureView} from "../src/client/shirePerf.ts";
import {SHIRE_GANDALF_BUDGET} from "../src/shared/xrPerf.ts";
import {ShireGandalf} from "../src/client/shireGandalf.ts";
import {ShireHobbits} from "../src/client/shireHobbits.ts";

let state:WorldState,height:Height;
const origin={x:SHIRE_X,z:SHIRE_Z};
const camera=new T.PerspectiveCamera();
beforeAll(async()=>{
  const data=await loadIsland(name=>readFile("public"+islandFolder+name));
  installIsland(data);
  height=(x,z)=>data.grid.elevation(x,z);
  const db=createMemoryStore(),world=openWorld(db),lib=new WorldLibrary(db,world);
  lib.migrate();
  state=world.getState();
  const starter=lib.preview("starter-island");
  expect(seedMiddleEarth(starter)).toBe(false);
  expect(starter.templates.some(t=>t.id===template)).toBe(false);
});

it("installs once, preserving anchors, transfers, deletions and other residents",()=>{
  expect(state.objects.filter(o=>o.templateId===template).map(o=>o.id)).toEqual([id]);
  const old=structuredClone(state);
  old.objects=old.objects.filter(o=>o.id!==id);
  old.landmarks=old.landmarks.filter(m=>m.id!==template);
  old.templates=old.templates.filter(t=>t.id!==template);
  const before=structuredClone(old.objects);
  const away=structuredClone(old);
  away.portalAway=[id];
  expect(seedMiddleEarth(away)).toBe(true);
  expect(away.objects).toEqual(before);
  expect(seedMiddleEarth(old)).toBe(true);
  expect(seedMiddleEarth(old)).toBe(false);
  expect(old.templates.filter(t=>t.id===template)).toHaveLength(1);
  const o=old.objects.pop()!;
  expect(o.id).toBe(id);
  expect(o.position.y).toBeCloseTo(height(o.position.x,o.position.z));
  expect(dry(o.position.x-SHIRE_X,o.position.z-SHIRE_Z,height,false)).toBe(true);
  expect(seedMiddleEarth(old)).toBe(false);
  expect(old.objects).toEqual(before);
});

function setup(span=true,hobbits?:ShireHobbits){
  const sim=new ShireGandalf(hobbits);
  sim.sync(state.objects.filter(o=>span || o.id!==bridge.id));
  const root=sim.root(id)!,eye=new T.Vector3(20,27,-10);
  const tick=(sun:number,grab=false)=>sim.update(.1,sun,eye,height,camera,origin,()=>grab);
  return {sim,root,eye,tick};
}

it.each([true,false])("stays dry and grounded through the full tour, dusk and night with bridge=%s",span=>{
  const {sim,root,eye,tick}=setup(span);
  let last:T.Vector3|undefined;
  const visited=new Set<string>();
  const clips=new Set<string>();
  for(const [sun,count] of [[25,6200],[6,2800],[-6.1,3400],[25,80]]){
    for(let i=0;i<count;i++){
      // Alternate a stationary distant observer and a player beside him.
      if(i%1000<500)eye.set(20,27,-10);
      else eye.copy(root.position).add(new T.Vector3(3,1.6,0));
      tick(sun);
      const p=root.position,{y}=p;
      const seated=!!sim["wizard"]?.seated;
      const x=p.x-(seated?Math.sin(root.rotation.y)*.14:0);
      const z=p.z-(seated?Math.cos(root.rotation.y)*.14:0);
      if(!root.visible || Math.abs(x)>100 || z< -88 || z>61 || !dry(x,z,height,span) ||
        (last && (!drySegment(last,{x,z},height,span) || last.distanceTo(p)>.8)))throw Error("Unsafe step "+p.toArray());
      const terrain=height(x+SHIRE_X,z+SHIRE_Z);
      const porch=Math.abs(x-inn.x)<11 && z>inn.z+3.5 && z<inn.z+7.25;
      const floor=span && onDeck(x,z)?bridge.y+deckHeight(z-STREAM_Z):porch?Math.max(terrain,inn.y+.24):terrain;
      if(Math.abs(y-(seated?.32:0)-floor)>1e-6)throw Error("Lost support "+p.toArray());
      last=p.clone();
      if(sun===25){
        clips.add(sim["wizard"]!.clip);
        for(const [key,q] of Object.entries(places)){
          if(!Array.isArray(q) && Math.hypot(x-q.x,z-q.z)<.25)visited.add(key);
        }
      }
    }
    if(sun===6){
      expect(sim["wizard"]).toMatchObject({seated:true,clip:"smoke"});
      expect(Math.hypot(root.position.x+9,root.position.z+74)).toBeLessThan(1);
    }else if(sun<0)expect(Math.hypot(root.position.x-bag.x,root.position.z-(bag.z-1.6))).toBeLessThan(.01);
  }
  for(const place of ["bagEnd","partyTree","millpondBank","greenDragon",...(span?["bridge"]:[])])
    expect(visited).toContain(place);
  for(const clip of ["walk","smoke","look","sparkle"])expect(clips).toContain(clip);
},20000);

it("smokes standing at the Green Dragon if its bench is missing",()=>{
  const {sim,root,tick}=setup();
  const benches=new Set(scenerySites.filter(s=>s.kind==="bench").map(s=>s.id));
  sim.sync(state.objects.filter(o=>!benches.has(o.id)));
  for(let i=0;i<1200;i++)tick(0);
  expect(sim["wizard"]).toMatchObject({seated:false,clip:"smoke"});
  const {x,z}=places.greenDragon;
  expect(Math.hypot(root.position.x-x,root.position.z-z)).toBeLessThan(.01);
  sim.sync([]);
});

it("braces, rejects wet and out-of-bounds grabs, recovers and never sheds debris",()=>{
  const {sim,root,tick}=setup();
  const o=structuredClone(state.objects.find(o=>o.id===id)!);
  const direction={x:1,y:0,z:1};
  for(const kind of ["blast","crush","torch","impact","throw"] as const){
    expect(applyPhysicalForce(o,{kind,force:500,direction})).toMatchObject({
      destroyed:false,damage:0,debris:[],body:{material:"organic",grabbable:true,burning:false,destructible:false}});
  }
  tick(25);
  const first=root.position.clone();
  for(const [x,z] of [[45,STREAM_Z],[200,10],[45,-76]]){
    root.position.set(x,100,z);
    tick(25,true);
    expect(root.position.distanceTo(first)).toBeLessThan(.001);
  }
  tick(25);
  sim.explode(o.position,id,origin);
  tick(25);
  expect(sim["wizard"]!.clip).toBe("stumble");
  for(let i=0;i<40;i++)tick(25);
  expect(sim["wizard"]!.clip).toBe("walk");
  expect(sim.root(id)).toBe(root);
  sim.sync([]);
  expect(sim.root(id)).toBeUndefined();
});

it("greets an approaching player and exchanges a bow and wave with a walker",()=>{
  const hobbits=new ShireHobbits();
  const {sim,root,eye,tick}=setup(true,hobbits);
  tick(25);
  eye.copy(root.position).add(new T.Vector3(2,1.6,0));
  tick(25);
  expect(sim["wizard"]!.clip).toBe("tipHat");
  eye.x+=10;
  for(let i=0;i<24;i++)tick(25);
  const walker=structuredClone(state.objects.find(o=>o.id==="shire-hobbit-7")!);
  walker.position={x:root.position.x+SHIRE_X+1.8,y:root.position.y,z:root.position.z+SHIRE_Z};
  hobbits.sync([walker]);
  const clips=new Set<string>();
  for(let i=0;i<60;i++){
    hobbits.update(.1,25,eye,height,camera,origin);
    tick(25);
    clips.add(sim["wizard"]!.clip);
    clips.add(hobbits["list"][0].clip);
  }
  for(const clip of ["greetHobbit","wave","chuckle"])expect(clips).toContain(clip);
  expect(hobbits["list"][0].visitor).toBeUndefined();
});

it("keeps the live root on refresh and steps around a player blocking the lane",()=>{
  const {sim,root,eye,tick}=setup();
  tick(25);
  const r=sim["wizard"]!,next=r.path.at(-1)!;
  const yaw=Math.atan2(next.x-r.pos.x,next.z-r.pos.z);
  eye.copy(root.position).add(new T.Vector3(Math.sin(yaw),1.6,Math.cos(yaw)));
  let clearance=Infinity;
  for(let i=0;i<45;i++){
    tick(25);
    clearance=Math.min(clearance,Math.hypot(root.position.x-eye.x,root.position.z-eye.z));
    if(i===10)sim.sync(structuredClone(state.objects));
  }
  expect(sim.root(id)).toBe(root);
  expect(clearance).toBeGreaterThan(.55);
  expect(r.stumble).toBe(0);
  expect(r.rig!.nameplate.name).toBe("Gandalf");
});

it("corrects submerged anchors and loss of the deck without moving the saved anchor",()=>{
  const {sim,root,tick}=setup();
  const objects=structuredClone(state.objects);
  const o=objects.find(o=>o.id===id)!;
  o.position={x:SHIRE_X,y:bridge.y,z:SHIRE_Z+STREAM_Z};
  sim.sync(objects);
  tick(25);
  const p=sim.root(id)!.position;
  expect(root.parent).toBeNull();
  expect(onDeck(p.x,p.z)).toBe(true);
  sim.sync(objects.filter(o=>o.id!==bridge.id));
  tick(25);
  expect(dry(p.x,p.z,height,false)).toBe(true);
  expect(o.position.z).toBe(SHIRE_Z+STREAM_Z);
  o.position.x+=45;
  sim.sync(objects,"reload");
  tick(25);
  const corrected=sim.root(id)!.position;
  expect(dry(corrected.x,corrected.z,height,false)).toBe(true);
});

it.each([.05,.5])("finishes one greeting while followed at %s seconds per frame",dt=>{
  const {sim,root,eye,tick}=setup();
  tick(25);
  const start=root.position.clone(),r=sim["wizard"]!;
  let greeting=0;
  for(let i=0;i<10/dt;i++){
    eye.copy(root.position).add(new T.Vector3(3,1.6,0));
    sim.update(dt,25,eye,height,camera,origin);
    if(r.clip==="tipHat")greeting+=dt;
  }
  expect(greeting).toBeGreaterThanOrEqual(2);
  expect(greeting).toBeLessThanOrEqual(3);
  expect(r.clip).toBe("walk");
  expect(root.position.distanceTo(start)).toBeGreaterThan(8);
  sim.sync([]);
});

it("keeps walking across repeated camera approaches and greets on a later return",()=>{
  const {sim,root,eye,tick}=setup();
  tick(25);
  const r=sim["wizard"]!,start=root.position.clone();
  for(let i=0;i<120;i++){
    eye.copy(root.position).add(new T.Vector3(i%15===14?7:1.3,1.6,0));
    tick(25);
    if(i>=30)expect(r.clip).toBe("walk");
  }
  expect(root.position.distanceTo(start)).toBeGreaterThan(9);
  eye.set(20,27,-10);
  for(let i=0;i<460;i++)tick(25);
  eye.copy(root.position).add(new T.Vector3(3,1.6,0));
  tick(25);
  expect(r.clip).toBe("tipHat");
  sim.sync([]);
});

it("fits the near budget with the label, smoke and sparks all visible",()=>{
  const {sim,root,eye,tick}=setup();
  tick(25);
  eye.copy(root.position).add(new T.Vector3(0,1.6,4));
  tick(25);
  const view=new T.PerspectiveCamera(90,1,.01,120);
  view.position.copy(eye);
  view.lookAt(root.position.clone().add(new T.Vector3(0,1,0)));
  const {rig,animator}=sim["wizard"]!;
  expect(rig!.lod0.visible).toBe(true);
  const base=measureView(sim.group,view);
  expect(base.calls).toBe(2);
  for(const clip of ["smoke","sparkle"] as const){
    const frames=clip==="smoke"?45:10;
    for(let i=0;i<frames;i++)animator!.update(.1,{clip,lodTier:0,speed:0});
  }
  const peak=measureView(sim.group,view);
  expect(peak.triangles).toBe(base.triangles+22);
  expect(peak.calls).toBe(base.calls+11);
  expect(peak.calls).toBeLessThanOrEqual(SHIRE_GANDALF_BUDGET.calls);
  expect(peak.triangles).toBeLessThanOrEqual(SHIRE_GANDALF_BUDGET.triangles);
  sim.sync([]);
});
