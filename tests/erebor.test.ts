import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { buildHydrology } from "../src/client/hydrology.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { ereborArrivals, ereborDeck, ereborLod, ereborPeak, ereborPosts, ereborSites, houses, smaugAnchor, smaugLod, smaugPose } from "../src/shared/erebor.ts";
import { seedErebor } from "../src/shared/ereborSeed.ts";
import { installIsland, loadIsland, parseHydrology, type Island } from "../src/shared/heightmap.ts";
import { lodChoice } from "../src/shared/lod.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { MINAS_TIRITH_BUDGET } from "../src/shared/xrPerf.ts";
import { framed, strikeFrame } from "../src/shared/structure.ts";
import { dryTeleport, teleportPoseFor } from "../src/shared/teleport.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";

const read=(f:string)=>readFile("public/worlds/middle-earth/"+f);
let data:Island,state:WorldState,water:ReturnType<typeof buildHydrology>,baked:Buffer;
beforeAll(async()=>{
  baked=await read("hydrology.json");
  data=await loadIsland(read);
  installIsland(data);
  water=buildHydrology(data.water);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const ground=(x:number,z:number)=>data.grid.elevation(x,z);
const floor=(x:number,y:number,z:number)=>supportHeight(x,z,y,ground(x,z),water.level(x,z,0),state.objects);

it("keeps the summit and resolves each arrival on dry unobstructed support",()=>{
  expect(seedErebor(state)).toBe(false);
  for(const {name,at} of [...ereborArrivals,{name:"Erebor Peak",at:ereborPeak}]){
    const mark=state.landmarks.find(m=>m.name===name)!;
    expect(mark.position).toEqual(at);
    const p=teleportPoseFor(state,mark.id);
    expect(dryTeleport(p,state)).toBe(true);
    expect(blockedAtFortress(p.x,p.y,p.z,state.objects)).toBe(false);
    expect(p.y).toBeCloseTo(floor(p.x,p.y,p.z)+.08);
    if(at!==ereborPeak){
      expect(p).toMatchObject({x:at.x,z:at.z});
      expect(p.y).toBeCloseTo(at.y+.08);
      expect(Math.cos(p.yaw)).toBeGreaterThan(.95);
    }
  }
});
it("leaves a 16 by 28 metre dry hall between the guardians",()=>{
  for(let x=4392;x<=4408;x+=2)for(let z=-4034;z<=-4000;z+=2){
    expect(floor(x,40,z)).toBe(40);
    expect(water.level(x,z,0)).toBe(0);
    for(const y of [40,54,68])expect(blockedAtFortress(x,y,z,state.objects)).toBe(false);
  }
  for(const x of [4376,4424])expect(blockedAtFortress(x,66,-4012,state.objects)).toBe(true);
  expect(water.level(4434,-4009,0)).toBeCloseTo(26);
  expect(ground(4434,-4009)).toBeLessThan(26);
  expect(ground(4400,-4068)).toBeGreaterThan(140);
});
it("only regrades the upper Celduin and Long Lake in memory",async()=>{
  const original=parseHydrology(JSON.parse(baked.toString()));
  const river=data.water.rivers.find(r=>r[0].z===-4011)!;
  const lake=data.water.lakes.find(l=>l.rings[0].some(p=>p.x===4320))!;
  expect(Math.min(...lake.rings[0].map(p=>p.z))).toBe(-3820);
  expect(river.at(-1)!.z).toBeGreaterThan(-3820);
  for(const p of river){
    expect(ground(p.x,p.z)).toBeLessThan(26);
    if(p.z< -3830)expect(p.width).toBeLessThanOrEqual(20);
  }
  expect(data.water.rivers.filter((r,i)=>JSON.stringify(r)!==JSON.stringify(original.rivers[i]))).toEqual([river]);
  expect(data.water.lakes.slice(0,original.lakes.length).filter((l,i)=>JSON.stringify(l)!==JSON.stringify(original.lakes[i]))).toEqual([lake]);
  const surface=buildHydrology({rivers:[river],lakes:[lake]});
  const forest=buildHydrology(original);
  for(const [x,z] of [[4325,-3600],[4401.6,-3541.5],[4412,-3524]]){
    expect(surface.level(x,z,0)).toBeCloseTo(26);
    expect(water.level(x,z,0)).toBeCloseTo(forest.level(x,z,0));
  }
  for(const [x,z] of [[4490,-3600],[4412,-3524],[4415,-3890],[4415,-3821],[4440,-3600]]){
    expect(water.level(x,z,0)).toBeCloseTo(26);
    expect(ground(x,z)).toBeLessThan(26);
  }
  expect(ground(4399,-3860)).toBeGreaterThan(26);
  expect(houses.length).toBeGreaterThanOrEqual(35);
  for(const {x,z} of houses){
    expect(surface.level(4440+x,-3600+z,0)).toBeCloseTo(26);
    expect(ground(4440+x,-3600+z)).toBeLessThan(26);
  }
  expect(floor(4440,29,-3600)).toBe(29);
  expect(floor(4465.5,29,-3600)).toBeCloseTo(30.1);
  expect(floor(4415,30,-3890)).toBe(31);
  expect(ereborDeck("erebor-ravenhill",0,0)).toBe(2);
  expect((await read("hydrology.json")).equals(baked)).toBe(true);
});
it("banks left, beats and glides above the peak and builds heat before each jet",()=>{
  const phases=new Set<string>();
  for(let t=0;t<230;t+=.25){
    const p=smaugPose(t),next=smaugPose(t+.25),x=p.x-ereborPeak.x,z=p.z-ereborPeak.z;
    expect(Math.hypot(x,z)).toBeCloseTo(1000);
    expect(x*(next.z-p.z)-z*(next.x-p.x)).toBeLessThan(0);
    expect(Math.hypot(next.x-p.x,next.z-p.z)*4).toBeCloseTo(27.5);
    expect(p.y>=1230 && p.y<=1300 && p.y>ground(p.x,p.z)).toBe(true);
    expect(p.bank*180/Math.PI).toBeGreaterThanOrEqual(15);
    expect(p.bank*180/Math.PI).toBeLessThanOrEqual(25);
    expect(p.amplitude>=0 && p.amplitude<=1 && (!p.gliding || !p.amplitude)).toBe(true);
    phases.add(p.firePhase);
  }
  expect(phases.size).toBe(3);
  expect(smaugPose(2).jet).toBe(1);
  expect(smaugPose(76).glow).toBeGreaterThan(.5);
  expect(smaugPose(19).gliding).toBe(true);
  expect(smaugPose(5).amplitude).toBe(1);
});
it("removes broken supports from rendering and collision and collapses after three hits",()=>{
  for(const site of ereborSites){
    const o=structuredClone(state.objects.find(o=>o.id===site.id)!);
    const root=catalogModel(site.id)!;
    expect(framed(o)).toBe(true);
    ereborPosts(site.id).slice(0,3).forEach((p,i)=>{
      const x=site.x+p.x,y=site.y+p.y,z=site.z+p.z;
      expect(blockedAtFortress(x,y,z,[o])).toBe(true);
      expect(strikeFrame(o,{x,y,z},18,false)).toEqual({hit:true,collapse:i===2});
      syncPosts(root,Number(o.props.brokenPosts));
      expect((root.children[0] as T.InstancedMesh).count).toBe(5-i);
      expect(blockedAtFortress(x,y,z,[o])).toBe(false);
    });
    o.props.destroyed=true;
    expect(supportHeight(site.x,site.z,site.y+5,0,0,[o])).toBe(0);
  }
});
it("steps through four cached levels, then culls every model",()=>{
  const camera=new T.OrthographicCamera(-500,500,500,-500,.1,1000);
  camera.position.z=500;
  const total=[0,1,2].map(()=>({calls:0,triangles:0}));
  for(const site of [...ereborSites,smaugAnchor]){
    const dragon=site===smaugAnchor,band=dragon?smaugLod:ereborLod;
    const root=catalogModel(site.id)!,tick=modelTicks.get(root)!;
    let previous=Infinity;
    for(const [i,d] of [0,band.near+20,band.mid+20,band.far+20,band.hide+1].entries()){
      for(const t of [2*i,2*i+1]){
        const p=smaugPose(t);
        const x=dragon?p.x-site.x:0,z=dragon?p.z-site.z:0;
        tick(0,t,x+d,z);
        camera.position.set(x,0,z+500);
      }
      expect(lodChoice(d,band).level).toBe(i===4?-1:i);
      const cost=measureView(root,camera);
      if(dragon && i<3){
        expect(cost.calls).toBe(smaugPose(2*i+1).jet>0?2:1);
        if(i===0){
          expect(cost.triangles).toBeGreaterThanOrEqual(2500);
          expect(cost.triangles).toBeLessThanOrEqual(5000);
        }
      }
      if(!dragon && i<3){
        total[i].calls+=cost.calls;
        total[i].triangles+=cost.triangles;
      }
      expect(cost.triangles).toBeLessThan(previous);
      previous=cost.triangles;
      if(i===3)expect(cost).toEqual({triangles:2,calls:1});
      if(i===4)expect(cost.calls).toBe(0);
      if(i===0 && dragon)expect(root.getObjectByProperty("type","SkinnedMesh")).toBeDefined();
    }
  }
  for(const [i,tier] of (["near","mid","far"] as const).entries()){
    expect(total[i].calls).toBeLessThanOrEqual(MINAS_TIRITH_BUDGET[tier].calls);
    expect(total[i].triangles).toBeLessThanOrEqual(MINAS_TIRITH_BUDGET[tier].triangles);
  }
});
it("uses hysteresis and retires a fading level even after a rapid reversal",()=>{
  const root=catalogModel("erebor-dale")!,tick=modelTicks.get(root)!;
  tick(0,0,0,0);
  const near=root.children[1];
  tick(0,1,ereborLod.near+3,0);
  expect(root.children[1]).toBe(near);
  tick(0,2,ereborLod.near+15,0);
  expect(root.children).toHaveLength(3);
  tick(0,2.1,0,0);
  tick(0,3,0,0);
  expect(root.children).toHaveLength(2);
  expect(root.children[1]).toBe(near);
});

it("keeps the carved gate at Lake-town distance",()=>{
  expect(ereborLod).toMatchObject({mid:780,far:1800});
  expect(lodChoice(530,ereborLod).level).toBe(1);
});

it("renders the skinned body and jet together in two calls",()=>{
  const camera=new T.OrthographicCamera(-100,100,100,-100,.1,500);
  const root=catalogModel(smaugAnchor.id)!,tick=modelTicks.get(root)!;
  const p=smaugPose(2),x=p.x-smaugAnchor.x,z=p.z-smaugAnchor.z;
  camera.position.set(x,p.y-smaugAnchor.y,z+200);
  tick(0,2,x,z);
  const cost=measureView(root,camera);
  expect(cost.calls).toBe(2);
  expect(cost.triangles).toBeGreaterThan(2500);
  expect(cost.triangles).toBeLessThanOrEqual(5000);
});
