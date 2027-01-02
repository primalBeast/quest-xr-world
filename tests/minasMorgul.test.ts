import { readFile } from "node:fs/promises";
import * as T from "three";
import { beforeAll, expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { syncPosts } from "../src/client/collapse.ts";
import { buildHydrology } from "../src/client/hydrology.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { HeightGrid, installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { beamStrength, signal } from "../src/client/minasMorgulMaterials.ts";
import { bridgeY, gate, tower, morgulArrivals, morgulLod, morgulPosts, morgulSites, morgulTemplate } from "../src/shared/minasMorgul.ts";
import { seedMinasMorgul } from "../src/shared/minasMorgulSeed.ts";
import { ShireLighting } from "../src/client/shireLighting.ts";
import { fortressSite } from "../src/shared/fortress.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { framed } from "../src/shared/structure.ts";
import { dryTeleport, teleportDestinations, teleportPoseFor, teleportSortKey } from "../src/shared/teleport.ts";
import { ensureChunkDelta, sampleHeight, worldToChunk } from "../src/shared/terrain.ts";
import { blockedAtFortress, equilibriumY, supportHeight, WADE_DEPTH } from "../src/shared/waterPhysics.ts";

let state:WorldState,grid:HeightGrid,raw:HeightGrid,water:ReturnType<typeof buildHydrology>;
beforeAll(async()=>{
  const data=await loadIsland(f=>readFile("public/worlds/middle-earth/"+f));
  grid=data.grid;
  raw=new HeightGrid(grid.width,grid.height,grid.samples,grid.size,grid.min,grid.max,grid.sea);
  water=buildHydrology(data.water);
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state=world.getState();
});
const floor=(x:number,z:number,last:number)=>supportHeight(x,z,last,grid.elevation(x,z),water.level(x,z,0),state.objects);
const blocked=(x:number,y:number,z:number)=>blockedAtFortress(x,y,z,state.objects);
function placed(id:string){
  const root=catalogModel(morgulTemplate)!;
  root.userData.objectId=id;
  return root;
}

it("migrates once within the catalog cap, preserving objects, portal transfers and destinations",()=>{
  expect(state.templates.length).toBeLessThanOrEqual(128);
  expect(seedMinasMorgul(state)).toBe(false);
  const saved=structuredClone(state);
  saved.objects=saved.objects.filter(o=>!morgulSites.some(s=>s.id===o.id));
  saved.landmarks=saved.landmarks.filter(m=>!morgulArrivals.some(a=>a.id===m.id));
  const before=structuredClone(saved);
  saved.portalAway=[tower];
  expect(seedMinasMorgul(saved)).toBe(true);
  expect(saved.objects.slice(0,before.objects.length)).toEqual(before.objects);
  expect(saved.templates).toEqual(before.templates);
  expect(saved.objects.some(o=>o.id===tower)).toBe(false);
  expect(seedMinasMorgul(saved)).toBe(false);
  const names=teleportDestinations(state).map(d=>d.name);
  expect(names).toEqual(expect.arrayContaining([...teleportDestinations(before).map(d=>d.name),
    "Osgiliath","Osgiliath Bridge","Minas Morgul","Morgul Bridge","Minas Tirith","Cirith Ungol","Bree","Treebeard"]));
  expect(names).toEqual([...names].sort((a,b)=>teleportSortKey(a).localeCompare(teleportSortKey(b)) || a.localeCompare(b)));
  for(const {id,name,at} of morgulArrivals){
    const p=teleportPoseFor(state,id);
    expect(p).toMatchObject({name,x:at.x,z:at.z});
    expect(p.y).toBeCloseTo(at.y+.08);
    expect(dryTeleport(p,state)).toBe(true);
    expect(blocked(p.x,p.y,p.z)).toBe(false);
  }
  for(const id of ["osgiliath-west","cirith-tower","cirith-tunnel",...morgulSites.map(s=>s.id)])
    expect(fortressSite(morgulTemplate,id)?.id).toBe(id);
  expect(seedMinasMorgul({...before,biomeRules:{...before.biomeRules,preset:"starter-island"}})).toBe(false);
});

it("leaves the Morgulduin navigable and applies saved edits after grading",()=>{
  for(let x=2872;x<=2987;x++){
    const z=x<=2908.204?3435.356:x<=2961.872?3435.356-(x-2908.204)*.4737:3409.936+(x-2961.872)*.4444;
    const y=water.level(x,z,0);
    expect(grid.elevation(x,z)).toBe(raw.elevation(x,z));
    expect(y).toBeGreaterThan(120);
    expect(y-floor(x,z,y)).toBeGreaterThanOrEqual(WADE_DEPTH-.001);
    expect(blocked(x,y,z)).toBe(false);
  }
  const boat={...state.objects[0],templateId:"rowboat"},w=water.level(2900,3435,0);
  expect(equilibriumY(boat,w,floor(2900,3435,w))).toBeGreaterThan(w-.5);
  const {chunkX,chunkZ}=worldToChunk(2990,3380),edits=new Map();
  ensureChunkDelta(edits,chunkX,chunkZ).heights!.fill(.7);
  expect(sampleHeight(2990,3380,state.biomeRules,edits)).toBeCloseTo(grid.elevation(2990,3380)+.7);
});

it("walks the approach, bridge, hairpins and stair flights to the tower",()=>{
  const scene=new T.Group();
  for(const site of morgulSites){
    const root=placed(site.id);
    root.position.copy(site);
    modelTicks.get(root)!(0,0,site.x,site.z);
    scene.add(root);
  }
  scene.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0),0,1.75);
  // Check render geometry independently of the piecewise support function.
  const down=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,6);
  for(let z=3442;z<3461;z+=.5){
    down.ray.origin.set(2898.5,147,z);
    expect(down.intersectObject(scene)[0].point.y).toBeCloseTo(bridgeY(z),1);
    expect(floor(2898.5,z,146)).toBeCloseTo(bridgeY(z));
  }
  let last=139;
  const route=[[2885,3470],[2900,3461],[2900,3404],[2870,3404],[2870,3386],[2940,3386],
    [2967,3386],[2967,3356],[2976,3356],[2976,3380],[2990,3380]];
  for(let j=1;j<route.length;j++){
    const [x,z]=route[j-1],[u,v]=route[j],n=Math.ceil(Math.hypot(u-x,v-z)*5);
    for(let i=0;i<=n;i++){
      const a=x+(u-x)*i/n,b=z+(v-z)*i/n,y=floor(a,b,last),label=[a,y,b,last].join(",");
      expect(Math.abs(y-last),label).toBeLessThan(.255);
      expect(blocked(a,last,b),label).toBe(false);
      expect(y,label).toBeGreaterThan(water.level(a,b,0));
      if(i%10===0){
        ray.ray.origin.set(a,y+.26,b);
        expect(ray.intersectObject(scene).map(h=>[h.point,h.object.parent?.parent?.userData.objectId]),label).toEqual([]);
      }
      last=y;
    }
  }
  expect(last).toBeCloseTo(190);
  const o=structuredClone(state.objects.find(o=>o.id===gate)!);
  o.props.open=false;
  expect(blockedAtFortress(2940,169.8,3386,[o])).toBe(true);
  expect(blocked(2936,170,3378)).toBe(true);
});
it("turns only the crown and smoothly raises one signal per 78 seconds",()=>{
  const root=placed(tower),tick=modelTicks.get(root)!;
  tick(0,0,0,0);
  const head=root.getObjectByName("Turning crown")!,beam=root.getObjectByName("Signal")!;
  let prior=0,rises=0;
  for(let i=0;i<=780;i++){
    const t=i/10;
    tick(.1,t,0,0);
    expect(head.rotation.y).toBeCloseTo(70*Math.PI/180*Math.sin(t*Math.PI/39),3);
    expect(head.parent!.rotation.y).toBe(0);
    const strength=beamStrength.value;
    expect(beam.visible).toBe(strength>0);
    if(!prior && strength>0)rises++;
    if(t<62.5 || t>=72)expect(strength).toBe(0);
    if(t>=63.3 && t<=69)expect(strength).toBe(1);
    if(t===62)expect(signal.value).toBeGreaterThan(.5);
    expect(Math.abs(strength-prior)).toBeLessThan(.19);
    prior=strength;
  }
  expect(rises).toBe(1);
});

it("crossfades four decreasing tiers within the aggregate Quest budget",()=>{
  const cam=new T.OrthographicCamera(-600,600,600,-600,.1,1200);
  cam.position.z=600;
  const {near,mid,far,hide}=morgulLod;
  const totals=Array.from({length:5},()=>({triangles:0,calls:0}));
  for(const site of morgulSites){
    const root=placed(site.id),tick=modelTicks.get(root)!;
    tick(0,0,0,0);tick(0,1,near+2,0);
    expect(root.children).toHaveLength(1);
    let previous=Infinity;
    for(const [i,d] of [0,near+20,mid+20,far+20,hide+1].entries()){
      tick(0,78*i+2,d,0);
      if(i && i<4)expect(root.children).toHaveLength(2);
      tick(0,78*i+3,d,0);
      tick(0,65+78*i,d,0);
      const cost=measureView(root,cam);
      expect(cost.triangles).toBeLessThan(previous);
      previous=cost.triangles;
      totals[i].triangles+=cost.triangles;
      totals[i].calls+=cost.calls;
    }
  }
  console.log(totals);
  expect(totals[0].triangles).toBeLessThanOrEqual(110000);
  expect(totals[0].calls).toBeLessThanOrEqual(26);
  expect(totals[3].triangles).toBeLessThan(400);
  expect(totals[4]).toEqual({triangles:0,calls:0});
});

it("shares eight green lights, follows open state and removes demolished sources through fades",()=>{
  const lights=new ShireLighting(),eye=new T.Vector3(2900,147,3446),dir=new T.Vector3(0,0,-1);
  const roots=morgulSites.map(s=>{
    const root=placed(s.id);
    root.position.copy(s);
    const tick=modelTicks.get(root)!;
    tick(0,0,s.x,s.z);tick(0,1,s.x+210,s.z);
    expect(root.children).toHaveLength(2);
    expect(root.userData.nightLights.length).toBeGreaterThan(0);
    if(s.id===gate){
      const leaf=root.children[0].children.find(m=>m.userData.hinge)!;
      expect(Math.abs(leaf.rotation.y)).toBeCloseTo(Math.PI/2);
      root.userData.gateOpen=false;
      tick(0,1.1,s.x+210,s.z);
      expect(leaf.rotation.y).toBe(0);
    }
    return root;
  });
  const update=(items:T.Group[],time:number)=>lights.update(items,eye,dir,time,1,{x:0,z:0},()=>140);
  update(roots,1);
  expect(lights.halos.count).toBe(roots.reduce((n,r)=>n+r.userData.nightLights.length,0));
  expect(lights.lights).toHaveLength(8);
  expect(lights.lights.every(l=>l.intensity>0 && l.color.g>l.color.r*2)).toBe(true);
  update(roots.slice(1),2);
  expect(lights.lights.every(l=>!l.intensity || l.position.z<3409)).toBe(true);
  update([],3);
  expect(lights.halos.count).toBe(0);
  expect(lights.lights.every(l=>!l.intensity)).toBe(true);
});

it("breaks and restores each frame and its walking surface through the world API",()=>{
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  for(const site of morgulSites){
    const {id}=site;
    const saved=()=>world.getState().objects.find(o=>o.id===id)!;
    const pts=morgulPosts(id).map(p=>({x:site.x+p.x,y:site.y+p.y,z:site.z+p.z}));
    const deck=()=>supportHeight(site.x,site.z,200,0,0,[saved()]);
    expect(framed(saved())).toBe(true);
    const h=deck();
    expect(h).toBeGreaterThan(140);
    expect(world.applyForce(id,{kind:"slash",force:80,point:pts[0]}).damage).toBe(1);
    expect(saved().props.brokenPosts).toBe(1);
    expect(blockedAtFortress(pts[0].x,pts[0].y,pts[0].z,[saved()])).toBe(false);
    const root=placed(id);
    syncPosts(root,1);
    modelTicks.get(root)!(0,0,0,0);
    expect((root.getObjectByName("Morgul piers") as T.InstancedMesh).count).toBe(3);
    world.explode(pts[1]);
    expect(saved().props.brokenPosts).toBe(3);
    world.explode(pts[2]);
    expect(saved().props.destroyed).toBe(true);
    expect(deck()).toBe(0);
    const p=pts[3];
    expect(blockedAtFortress(p.x,p.y,p.z,[saved()])).toBe(false);
    world.restoreDestroyedObjects();
    expect(blockedAtFortress(p.x,p.y,p.z,[saved()])).toBe(true);
    expect(deck()).toBe(h);
  }
});
