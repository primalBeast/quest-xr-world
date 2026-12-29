import {readFile} from "node:fs/promises";
import {beforeAll,expect,it} from "vitest";
import * as T from "three";
import {installIsland,islandFolder,loadIsland} from "../src/shared/heightmap.ts";
import {SHIRE_X,SHIRE_Z,STREAM_Z,WATER_Y,bag,holes,inn,mill,scenerySites,deckHeight,shireArrival} from "../src/shared/shire.ts";
import {SHIRE_HOBBITS,HOBBIT_TEMPLATE_ID} from "../src/shared/shireHobbits.ts";
import {seedShire} from "../src/shared/shireSeed.ts";
import {applyPhysicalForce} from "../src/shared/physics.ts";
import type {WorldState} from "../src/shared/schema.ts";
import {createMemoryStore} from "../src/server/store.ts";
import {WorldLibrary} from "../src/server/library.ts";
import {openWorld} from "../src/server/world.ts";
import {ShireHobbits} from "../src/client/shireHobbits.ts";
import {measureView} from "../src/client/shirePerf.ts";

let state:WorldState,height:(x:number,z:number)=>number;
const origin={x:SHIRE_X,z:SHIRE_Z};
const residents=()=>state.objects.filter(o=>o.templateId===HOBBIT_TEMPLATE_ID);
beforeAll(async()=>{
  const data=await loadIsland(name=>readFile("public"+islandFolder+name));
  installIsland(data);
  height=(x,z)=>data.grid.elevation(x,z);
  const db=createMemoryStore(),world=openWorld(db);
  new WorldLibrary(db,world).migrate();
  state=world.getState();
});

it("upgrades a garden save once and leaves deleted buildings, residents and existing anchors alone",()=>{
  const old=structuredClone(state);
  old.objects=old.objects.filter(o=>o.templateId!==HOBBIT_TEMPLATE_ID && o.id!==bag.id);
  old.templates=old.templates.filter(t=>t.id!==HOBBIT_TEMPLATE_ID);
  old.landmarks=old.landmarks.filter(m=>m.id!=="shire-hobbits");
  const full=structuredClone(old);
  while(full.templates.length<128)full.templates.push({...full.templates[0],id:"extra-"+full.templates.length});
  expect(seedShire(full)).toBe(false);
  full.templates.pop();
  while(full.objects.length<3975)full.objects.push({...full.objects[0],id:"extra-"+full.objects.length});
  expect(seedShire(full)).toBe(false);
  full.objects.pop();
  expect(seedShire(full)).toBe(true);
  expect(full.objects).toHaveLength(4000);
  expect(full.templates).toHaveLength(128);
  const before=structuredClone(old.objects);
  expect(seedShire(old)).toBe(true);
  expect(old.objects.slice(0,before.length)).toEqual(before);
  expect(old.objects.some(o=>o.id===bag.id)).toBe(false);
  SHIRE_HOBBITS.forEach((p,i)=>{
    const o=old.objects[before.length+i];
    expect(o).toMatchObject({id:"shire-hobbit-"+i,name:p.name,templateId:HOBBIT_TEMPLATE_ID,
      props:{starter:true,hobbitIndex:i,hobbitSeed:p.seed}});
    expect(o.position.y).toBeCloseTo(height(o.position.x,o.position.z));
  });
  old.objects.pop();
  expect(seedShire(old)).toBe(false);
  expect(old.objects).toHaveLength(before.length+25);
});

it("returns impulses without wounds, fire, crushing or debris",()=>{
  const o=structuredClone(residents()[0]);
  for(const kind of ["punch","impact","kick","slash","heat","torch","burnout","throw","blast","crush"] as const){
    const result=applyPhysicalForce(o,{kind,force:500,direction:{x:1,y:0,z:0}});
    expect(result).toMatchObject({destroyed:false,damage:0,debris:[],body:{
      hp:result.body.maxHp,grabbable:true,crush:0,burning:false,destroyed:false}});
    expect(result.impulse.x).toBeGreaterThan(0);
    expect(o.props.torchUntil).toBeUndefined();
    expect(o.props.crushed).toBeUndefined();
  }
});

it("keeps the spawn budget, crosses the deck, gathers, goes indoors and returns at sunrise",()=>{
  const sim=new ShireHobbits();
  sim.sync(state.objects);
  const camera=new T.PerspectiveCamera(90,1,.25,400);
  const {x,z,pitch,yaw}=shireArrival;
  camera.position.set(x-SHIRE_X,height(x,z)+1.62,z-SHIRE_Z);
  camera.rotation.set(pitch,yaw,0,"YXZ");
  const tick=(sun:number)=>sim.update(.1,sun,camera.position,height,camera,origin);
  let crossings=0,maxCalls=0,maxTriangles=0,maxError=0;
  const grounded=new Set<number>(),fading=new Set<number>();
  for(const [sun,frames] of [[25,400],[6,2400],[-6,100],[-6.01,2600],[25,50]]){
    for(let i=0;i<frames;i++){
      tick(sun);
      if(i%10===0){
        const view=measureView(sim.group,camera);
        maxCalls=Math.max(view.calls,maxCalls);
        maxTriangles=Math.max(view.triangles,maxTriangles);
      }
      for(const r of sim["list"]){
        if(!r.active || !r.opacity)continue;
        const {x,y,z}=r.root.position,d=z-STREAM_Z;
        if(r.opacity<1 && r.activity==="home")fading.add(r.profile.seed);
        const deck=Math.abs(d)<=8 && Math.abs(x)<=1.6;
        if(deck)crossings++;
        const terrain=height(x+SHIRE_X,z+SHIRE_Z);
        const porch=Math.abs(x-inn.x)<11 && z>inn.z+3.5 && z<inn.z+7.25;
        const support=deck?WATER_Y+deckHeight(d):porch?Math.max(terrain,inn.y+.24):terrain;
        maxError=Math.max(maxError,Math.abs(y-r.lift-support));
        grounded.add(r.profile.seed);
      }
    }
    const overhead=new T.OrthographicCamera(-125,125,125,-125,.1,200);
    overhead.position.set(0,115,0);overhead.lookAt(0,0,0);
    sim.update(.1,sun,camera.position,height,overhead,origin);
    const outside=sim["list"].filter(r=>r.root.visible);
    expect(outside).toHaveLength(sun< -6?4:sun<=6?17:26);
    if(sun<=6)for(const {root} of outside){
      expect(Math.abs(root.position.x-inn.x)).toBeLessThan(10);
      expect(root.position.z-inn.z).toBeGreaterThan(3);
      expect(root.position.z-inn.z).toBeLessThan(10);
      if(sun< -6)expect(scenerySites.some(s=>s.kind==="lantern" &&
        Math.hypot(s.x-root.position.x,s.z-root.position.z)<7)).toBe(true);
    }
    if(sun< -6){
      for(const r of sim["list"].filter(r=>!r.root.visible)){
        const home=[bag,...holes,inn,mill].find(h=>h.id===r.profile.homeId)!;
        const doorZ=home.z+(home===inn?4.1:home===mill?4.6:-.65);
        expect(r.opacity).toBe(0);
        expect(fading.has(r.profile.seed)).toBe(true);
        expect(Math.hypot(r.root.position.x-home.x,r.root.position.z-doorZ)).toBeLessThan(.1);
      }
    }
  }
  expect(grounded.size).toBe(26);
  expect(maxError).toBeLessThan(1e-5);
  expect(crossings).toBeGreaterThan(100);
  expect(maxCalls).toBeGreaterThan(5);
  expect(maxCalls).toBeLessThanOrEqual(25);
  expect(maxTriangles).toBeLessThanOrEqual(45000);
  sim.sync([]);
  expect(sim.group.children).toHaveLength(0);
},15000);

it("retains a live rig across sync, recovers from knockback and culls outside the village",()=>{
  const sim=new ShireHobbits(),o=residents()[0];
  sim.sync([o]);
  const camera=new T.PerspectiveCamera(80,1,.01,200);
  const {x,y,z}=o.position;
  camera.position.set(x-SHIRE_X,y+1.4,z-SHIRE_Z+3);
  const tick=()=>sim.update(.05,30,camera.position,height,camera,origin);
  tick();
  const root=sim.root(o.id)!;
  expect(root.getObjectByName(o.name)?.visible).toBe(true);
  const start=root.position.clone();
  sim.hit(o.id,{kind:"blast",force:150,direction:{x:1,y:0,z:0}});
  for(let i=0;i<12;i++)tick();
  expect(root.position.x-start.x).toBeGreaterThan(.4);
  sim.sync([structuredClone(o)]);
  expect(sim.root(o.id)).toBe(root);
  for(let i=0;i<70;i++)tick();
  expect(root.position.distanceTo(start)).toBeLessThan(.02);
  camera.position.z+=130;tick();
  expect(root.visible).toBe(false);
  sim.sync([]);
});

it("uses tracked eyes and the floating origin for VR grabs, releases and live splash impacts",()=>{
  const sim=new ShireHobbits(),o=residents()[0];
  sim.sync([o]);
  const {x,y,z}=o.position;
  const base={x:x-1000,z:z+300};
  const rig=new T.Group(),eyes=new T.ArrayCamera();
  rig.position.set(x-base.x,y,z-base.z+4);
  for(const side of [-1,1]){
    const eye=new T.PerspectiveCamera(90,1,.1,120);
    eye.position.set(side*.032,1.5,0);
    eye.updateMatrix();
    eyes.cameras.push(eye);
  }
  const head=rig.position.clone();head.y+=1.5;
  const tick=(held=false)=>sim.update(.05,30,head,height,eyes,base,()=>held,rig);
  tick();
  const root=sim.root(o.id)!;
  expect(root.visible).toBe(true);
  const anchor=root.position.clone();
  const grip=anchor.clone().add(new T.Vector3(1,.7,1));
  root.position.copy(grip);
  tick(true);
  expect(root.position).toEqual(grip);
  tick();
  expect(root.position.x).toBeGreaterThan(anchor.x+.9);
  for(let i=0;i<100;i++)tick();
  expect(root.position.distanceTo(anchor)).toBeLessThan(.1);
  sim.explode({x:x+1,y:y+.5,z},null,base);
  for(let i=0;i<10;i++)tick();
  expect(root.position.x).toBeLessThan(anchor.x-.3);
  rig.rotation.y=Math.PI;
  tick();
  expect(root.visible).toBe(false);
  sim.sync([]);
});
