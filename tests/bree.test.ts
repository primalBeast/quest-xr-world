import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { breeArrivals, breeHouses, breeLod, breePosts, breeSites, gates, roadZ, town } from "../src/shared/bree.ts";
import { seedBree } from "../src/shared/breeSeed.ts";
import { installIsland, loadIsland, type Island } from "../src/shared/heightmap.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { ensureChunkDelta, sampleHeight, worldToChunk } from "../src/shared/terrain.ts";
import { framed, strikeFrame } from "../src/shared/structure.ts";
import { dryTeleport, teleportPoseFor } from "../src/shared/teleport.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";

let data:Island,state:WorldState;
beforeAll(async()=>{
  data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const ground=(x:number,z:number)=>data.grid.elevation(x,z);
const floor=(x:number,z:number,y=ground(x,z))=>supportHeight(x,z,y,ground(x,z),0,state.objects);
function clear(x:number,z:number,y=floor(x,z)){
  expect(blockedAtFortress(x,y,z,state.objects),[x,y,z].join(",")).toBe(false);
}
it("seeds once and places each arrival on dry support facing its target",()=>{
  expect(seedBree(state)).toBe(false);
  for(const {id,name,at,look} of breeArrivals){
    expect(state.landmarks.find(m=>m.name===name)?.position).toEqual(at);
    const p=teleportPoseFor(state,id);
    expect(p).toMatchObject({x:at.x,z:at.z,name});
    expect(dryTeleport(p,state)).toBe(true);
    expect(p.y).toBeCloseTo(at.y+.08);
    expect(p.y).toBeCloseTo(floor(p.x,p.z)+.08);
    expect(p.yaw).toBeCloseTo(Math.atan2(p.x-look.x,p.z-look.z));
    clear(p.x,p.z,p.y);
  }
});
it("keeps both causeways open through four metres of headroom",()=>{
  for(const g of gates)for(let i=-7;i<=3;i+=.5)for(let a=-2;a<=2;a+=.5){
    const x=town.x+g.x+i*g.s,z=town.z+g.z+a;
    expect(Math.abs(floor(x,z)-g.y)).toBeLessThan(.18);
    for(const h of [0,1.8,3.8])clear(x,z,g.y+h);
  }
});
it("grades the street, bank, ditch, terraces and summit",()=>{
  expect(ground(-5035,-2245)).toBeCloseTo(94);
  expect(ground(-5050,-2333)).toBeCloseTo(57.5);
  expect(ground(-5048.5,-2376.5)).toBeGreaterThan(58);
  expect(ground(-5048.5,-2380.5)).toBeLessThan(56.2);
  let last=60;
  for(let x=-62;x<=65;x+=.25){
    const z=roadZ(x)+town.z,y=ground(x+town.x,z);
    expect(Math.abs(y-last),String(x)).toBeLessThan(.0126);
    for(const offset of [-1.9,0,1.9])clear(x+town.x,z+offset);
    last=y;
  }
  expect(last).toBeCloseTo(55.5);
  expect(breeHouses.length).toBeGreaterThanOrEqual(28);
  for(const p of breeHouses){
    expect(ground(town.x+p.x,town.z+p.z)).toBeCloseTo(p.y);
    expect(blockedAtFortress(town.x+p.x,p.y,town.z+p.z,state.objects)).toBe(true);
  }
});
it("walks through the arch and both common-room doors to the yard and up the staircase",()=>{
  for(let z=-2320;z<=-2297;z+=.5){
    for(const x of [-5041.7,-5040,-5038.3,-5046.9,-5046,-5045.1]){
      clear(x,z);
      expect(floor(x,z)).toBeCloseTo(58);
      if(x>-5042)clear(x,z,61.5);
    }
  }
  for(let i=0;i<18;i++){
    const z=-2318+(i+.5)/3,y=58+i*.2;
    expect(floor(-5055,z,y)).toBeCloseTo(y+.2);
    clear(-5055,z,y);
  }
  expect(blockedAtFortress(-5051,58,-2320,state.objects)).toBe(true);
});
it("removes each damaged post from both the collision plan and rendering",()=>{
  for(const site of breeSites){
    const o=structuredClone(state.objects.find(o=>o.id===site.id)!);
    const root=catalogModel(site.id)!,posts=breePosts(site.id);
    expect(framed(o)).toBe(true);
    posts.slice(0,3).forEach((p,i)=>{
      const x=site.x+p.x,y=site.y+p.y,z=site.z+p.z;
      expect(blockedAtFortress(x,y,z,[o])).toBe(true);
      expect(strikeFrame(o,{x,y,z},18,false)).toEqual({hit:true,collapse:i===2});
      syncPosts(root,Number(o.props.brokenPosts));
      expect((root.children[0] as T.InstancedMesh).count).toBe(posts.length-i-1);
      expect(blockedAtFortress(x,y,z,[o]),site.id).toBe(false);
    });
    o.props.destroyed=true;
    expect(supportHeight(site.x,site.z,site.y+5,0,0,[o])).toBe(0);
  }
});
it("reduces geometry at every tier, then hides all four assemblies",()=>{
  const camera=new T.OrthographicCamera(-250,250,250,-250,.1,800);
  camera.position.z=300;
  const totals=[0,1,2].map(()=>({calls:0,triangles:0}));
  for(const site of breeSites){
    const root=catalogModel(site.id)!,tick=modelTicks.get(root)!;
    let previous=Infinity;
    for(const [i,d] of [0,breeLod.near+20,breeLod.mid+20,breeLod.far+20,breeLod.hide+1].entries()){
      tick(0,2*i,d,0);tick(0,2*i+1,d,0);
      const cost=measureView(root,camera);
      // measureView only counts triangles and sprites. Include the rain submission.
      root.traverseVisible(o=>{if(o instanceof T.LineSegments)cost.calls++;});
      expect(cost.triangles).toBeLessThan(previous);
      previous=cost.triangles;
      if(i<3){
        totals[i].calls+=cost.calls;
        totals[i].triangles+=cost.triangles;
      }
      if(i===3)expect(cost).toEqual({triangles:2,calls:1});
      if(i===4)expect(cost.calls).toBe(0);
    }
  }

  totals.forEach(({calls,triangles},i)=>{
    expect(calls).toBeLessThanOrEqual([24,21,10][i]);
    expect(triangles).toBeLessThanOrEqual([110000,31000,3800][i]);
  });
});

it("preserves saved sculpting on top of Bree's shared grade",()=>{
  const {x,z}=town,{chunkX,chunkZ}=worldToChunk(x,z);
  const edits=new Map();
  ensureChunkDelta(edits,chunkX,chunkZ).heights!.fill(.65);
  expect(sampleHeight(x,z,state.biomeRules,edits)).toBeCloseTo(58.15);
  const normal=data.grid.normal(x,z,{x:0,y:0,z:0});
  expect(Math.hypot(normal.x,normal.y,normal.z)).toBeCloseTo(1);
});
it("keeps the stables accessible through the east wing",()=>{
  let last=58;
  for(let x=-5044;x<=-5028;x+=.25){
    const z=-2303.25,y=floor(x,z,last);
    clear(x,z,y);
    expect(Math.abs(y-last)).toBeLessThan(.21);
    last=y;
  }
  expect(last).toBeCloseTo(59);
});
it("limits dynamic lighting and restores cached detail after an interrupted fade",()=>{
  const root=catalogModel("bree-pony")!,tick=modelTicks.get(root)!;
  tick(0,0,0,0);
  const near=root.children[1];
  const lights:T.PointLight[]=[];
  root.traverseVisible(o=>{if(o instanceof T.PointLight)lights.push(o);});
  expect(lights.every(l=>l.intensity===0)).toBe(true);
  const sources=()=>{
    let count=0;
    root.traverse(o=>{count+=o.userData.nightLights?.length??0;});
    return count;
  };
  expect(sources()).toBeGreaterThan(0);
  tick(0,1,36,0);
  tick(0,2,breeLod.near+3,0);
  expect(root.children[1]).toBe(near);
  tick(0,3,breeLod.near+15,0);
  expect(root.children.length).toBe(3);
  tick(0,3.1,0,0);
  tick(0,4,0,0);
  expect(root.children.length).toBe(2);
  expect(root.children[1]).toBe(near);
  expect(sources()).toBeGreaterThan(0);
});

it("leaves actual headroom beneath the rendered gate beams, arch and door lintels",()=>{
  for(const site of breeSites.slice(0,2)){
    const root=catalogModel(site.id)!;
    modelTicks.get(root)!(0,0,0,0);
    root.updateMatrixWorld(true);
    const check=(x:number,y:number,z:number,height:number)=>{
      const ray=new T.Raycaster(new T.Vector3(x,y+.14,z),new T.Vector3(0,1,0));
      const roof=ray.intersectObject(root)[0]?.point.y;
      expect(roof-y,[x,y,z].join(",")).toBeGreaterThanOrEqual(height);
    };
    if(site.id==="bree-gates"){
      for(const g of gates)for(const dz of [-2,0,2])check(g.x,g.y-town.y,g.z+dz,3.8);
    }else{
      for(const z of [0,10]){
        for(const x of [4.25,6,7.75])check(x,0,z,3.5);
        for(const x of [-.9,0,.9])check(x,0,z,2.5);
      }
    }
  }
});
