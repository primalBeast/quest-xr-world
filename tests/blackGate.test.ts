import { readFile } from "node:fs/promises";
import * as T from "three";
import { expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { openWorld } from "../src/server/world.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { BLACK_GATE_YAW, blackGateArrivals, blackGatePosts, blackGateSites, blackGateWallZ,
  blackGateWorld, blackGatePanels, blackGateScree, blackGateRubble, walkHeight } from "../src/shared/blackGate.ts";
import { seedBlackGate } from "../src/shared/blackGateSeed.ts";
import { HeightGrid, installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { applyPhysicalForce, defaultPhysics } from "../src/shared/physics.ts";
import { blastDistance } from "../src/shared/structure.ts";
import { dryTeleport, resolveTeleport, teleportDestinations, worldTeleportInput } from "../src/shared/teleport.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";
import { BLACK_GATE_BUDGET } from "../src/shared/xrPerf.ts";

function assemblies(){
  return blackGateSites.map(s=>({
    id:s.id,templateId:s.id,name:s.name,position:{...blackGateWorld(s),y:31},
    rotation:{x:0,y:Math.sin(BLACK_GATE_YAW/2),z:0,w:Math.cos(BLACK_GATE_YAW/2)},
    scale:{x:1,y:1,z:1},props:{},createdAt:"",updatedAt:""
  }));
}

it("keeps all four intact models in budget and preserves missing supports after culling",()=>{
  const camera=new T.OrthographicCamera(-320,320,320,-320,.1,640);
  camera.position.z=320;
  const models=blackGateSites.map(s=>catalogModel(s.id)!);
  for(const [d,tier] of [[179,"near"],[210,"mid"],[670,"far"],[4000,"far"]] as const){
    let calls=0,triangles=0;
    for(const root of models){
      modelTicks.get(root)!(0,0,d,0);
      const cost=measureView(root,camera);
      expect(cost.calls).toBeGreaterThan(1);
      calls+=cost.calls;
      triangles+=cost.triangles;
    }
    expect(calls).toBeLessThanOrEqual(BLACK_GATE_BUDGET[tier].calls);
    expect(triangles).toBeLessThanOrEqual(BLACK_GATE_BUDGET[tier].triangles);
  }
  models.forEach((root,i)=>{
    syncPosts(root,5);
    for(const d of [4200,640,180,0]){
      modelTicks.get(root)!(0,0,d,0);
      expect(root.visible).toBe(d<4200);
      const posts=root.children.find(m=>m instanceof T.InstancedMesh) as T.InstancedMesh;
      expect(posts.count).toBe(blackGatePosts(blackGateSites[i].id).length-2);
    }
  });
});

it("closes the leaves, plate fields and bay joints from both directions at every LOD",()=>{
  const wall=catalogModel("black-gate-wall")!,doors=catalogModel("black-gate-doors")!;
  for(const d of [0,300,800]){
    for(const root of [wall,doors]){
      modelTicks.get(root)!(0,0,d,0);
      root.updateMatrixWorld(true);
    }
    // Sample between ribs, away from straps. Include the centre seam and
    // the joins along both curved wings, with no support instances needed.
    for(const x of [0,-4,4,-12,12,...blackGatePanels.flatMap(p=>[p.x,p.x-Math.sign(p.x)*5])]){
      const isDoor=Math.abs(x)<24,root=isDoor?doors:wall;
      const z=blackGateWallZ(x);
      for(const side of [-1,1]){
        const ray=new T.Raycaster(new T.Vector3(x,25,z+side*25),new T.Vector3(0,0,-side));
        const hits=ray.intersectObject(root);
        expect(hits.some(hit=>!(hit.object instanceof T.InstancedMesh) &&
          (hit.point.z-z)*side>=(isDoor?3.49:4.9)),`x=${x}, range=${d}, side=${side}`).toBe(true);
      }
    }
  }
});

it("keeps the graded approach clear up to solid leaves and supports the rear walk",()=>{
  const objects=assemblies();
  function blocked(x:number,z:number,y=31){
    const w=blackGateWorld({x,z});
    return blockedAtFortress(w.x,y,w.z,objects);
  }
  const doors=catalogModel(objects[1].id)!;
  modelTicks.get(doors)!(0,0,0,0);
  doors.updateMatrixWorld(true);
  for(const x of [-14,-2,0,2,14]){
    for(let z=5;z<=210;z++)expect(blocked(x,z)).toBe(false);
    const ray=new T.Raycaster(new T.Vector3(x,1.65,10),new T.Vector3(0,0,-1));
    expect(ray.intersectObject(doors)[0].point.z).toBeGreaterThanOrEqual(3.5);
    expect(blocked(x,4)).toBe(true);
  }
  for(const x of [-84,84]){
    const z=blackGateWallZ(x);
    expect(blocked(x,z)).toBe(true);
    const w=blackGateWorld({x,z:z-7});
    expect(supportHeight(w.x,w.z,31+walkHeight,31,0,objects)).toBe(31+walkHeight);
    expect(blocked(x,z-7,31+walkHeight)).toBe(false);
  }
  for(const x of [-144,144])expect(blocked(x,16,100)).toBe(true);
  Object.assign(objects[1].props,{destroyed:true});
  expect(blocked(0,0)).toBe(false);
  expect(blocked(84,blackGateWallZ(84))).toBe(true);
  Object.assign(objects[0].props,{destroyed:true});
  const p=blackGateWorld({x:84,z:0});
  expect(supportHeight(p.x,p.z,80,31,0,objects)).toBe(31);
});

it("targets rotated wall, door and tower posts and collapses each on its third loss",()=>{
  assemblies().forEach((o,i)=>{
    expect(defaultPhysics(o.id,o.name)).toMatchObject({mass:480000,grabbable:false,flammable:false});
    function blast(j:number,force:number){
      const p=blackGatePosts(o.id)[j],s=blackGateSites[i];
      const point={...blackGateWorld({x:s.x+p.x,z:s.z+p.z}),y:31+p.y};
      expect(blastDistance(o,point,300)).toBeCloseTo(0);
      return applyPhysicalForce(o,{kind:"blast",area:true,point,force});
    }
    expect(blast(0,10).damage).toBe(0);
    expect(blast(0,15).damage).toBe(1);
    expect(o.props).not.toHaveProperty("brokenPosts");
    expect(blast(0,82).destroyed).toBe(false);
    expect(blast(1,82).destroyed).toBe(false);
    expect(o.props).toMatchObject({brokenPosts:3});
    expect(blast(2,82).destroyed).toBe(true);
    expect(o.props).toMatchObject({brokenPosts:7});
  });
});

it("seeds the four footings and both dry arrivals without grading the marsh",async()=>{
  const data=await loadIsland(file=>readFile("public/worlds/middle-earth/"+file));
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  const input=worldTeleportInput(world);
  const state=world.getState();
  const ids=blackGateSites.map(s=>s.id);
  expect(state.objects.filter(o=>ids.includes(o.id))).toHaveLength(4);
  expect(seedBlackGate(state)).toBe(false);
  // A later load must respect deliberate removals even if both marks are gone.
  state.landmarks=state.landmarks.filter(m=>!blackGateArrivals.some(a=>a.id===m.id));
  state.objects=state.objects.filter(o=>o.id!=="black-gate-doors");
  expect(seedBlackGate(state)).toBe(false);
  expect(state.objects.some(o=>o.id==="black-gate-doors")).toBe(false);
  for(const site of blackGateSites){
    const o=input.objects.find(o=>o.id===site.id)!;
    expect(o.position.y).toBeCloseTo(31);
    expect(o.position).toMatchObject(blackGateWorld(site));
  }
  for(const [id,name,z] of [["black-gate","Black Gate",92],["towers-of-the-teeth","Towers of the Teeth",210]] as const){
    const position=blackGateWorld({x:0,z});
    const marks=input.landmarks.filter(m=>m.id===id);
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({name,position});
    const dest=teleportDestinations(input).find(d=>d.id===id)!;
    expect(dest).toMatchObject({name,lookX:2680,lookZ:1880});
    const pose=resolveTeleport(dest,input);
    expect(pose).toMatchObject(position);
    expect(pose.yaw).toBeCloseTo(BLACK_GATE_YAW,6);
    expect(pose.y).toBeCloseTo(data.grid.elevation(pose.x,pose.z)+.08);
    expect(data.grid.normal(pose.x,pose.z,{x:0,y:0,z:0}).y).toBeGreaterThan(.94);
    expect(dryTeleport(pose,input)).toBe(true);
    expect(blockedAtFortress(pose.x,pose.y,pose.z,input.objects)).toBe(false);
  }
  const g=data.grid,raw=new HeightGrid(g.width,g.height,g.samples,g.size,g.min,g.max,g.sea);
  for(const x of [-144,-84,-24,0,24,84,144]){
    const w=blackGateWorld({x,z:blackGateWallZ(x)});
    expect(g.elevation(w.x,w.z)).toBeCloseTo(31,6);
  }
  for(const x of [-14,0,14])for(let z=6;z<=210;z+=2){
    const w=blackGateWorld({x,z}),y=g.elevation(w.x,w.z);
    if(x===0 && z<=120)expect(y).toBeCloseTo(31-25.5*T.MathUtils.smoothstep(z,10,164),5);
    expect(blockedAtFortress(w.x,y,w.z,input.objects)).toBe(false);
    expect(g.normal(w.x,w.z,{x:0,y:0,z:0}).y).toBeGreaterThan(.9);
  }
  for(const b of [...blackGateScree,...blackGateRubble]){
    const w=blackGateWorld(b);
    expect(31+b.y-.5*b.r).toBeLessThan(g.elevation(w.x,w.z));
  }
  for(const z of [164,210,228,260]){
    const w=blackGateWorld({x:0,z});
    expect(g.elevation(w.x,w.z)).toBeCloseTo(raw.elevation(w.x,w.z),7);
    if(z>170)expect(g.normal(w.x,w.z,{x:0,y:0,z:0})).toEqual(raw.normal(w.x,w.z,{x:0,y:0,z:0}));
  }
});
