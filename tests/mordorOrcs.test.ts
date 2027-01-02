import * as T from "three";
import { buildHydrology } from "../src/client/hydrology.ts";
import { MordorOrcs } from "../src/client/mordorOrcs.ts";
import { OrcAnimator } from "../src/client/mordorOrcAnim.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { MORDOR_ORC_BUDGET } from "../src/shared/xrPerf.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { readFile } from "node:fs/promises";
import { beforeAll, expect, test, vi } from "vitest";
import { installIsland, islandFolder, loadIsland } from "../src/shared/heightmap.ts";
import { MORDOR_ORCS, MOUNT_DOOM, generateOrcAppearance, isInsideMordor,
  isInCaldera, isMordorOrc, isOrcWalkable, orcTemplate } from "../src/shared/mordorOrcs.ts";
import { createOrcRig } from "../src/client/mordorOrcModels.ts";

test("stable identities, varied kit and three complete bands",()=>{
  expect(MORDOR_ORCS).toHaveLength(12);
  for(const key of ["name","seed","id"] as const)expect(new Set(MORDOR_ORCS.map(p=>p[key])).size).toBe(12);
  expect(new Set(MORDOR_ORCS.map(p=>JSON.stringify(p.appearance))).size).toBe(12);
  expect(new Set(MORDOR_ORCS.map(p=>p.role)).size).toBe(7);
  expect(new Set(MORDOR_ORCS.map(p=>p.appearance.weapon)).size).toBe(7);
  expect(new Set(MORDOR_ORCS.map(p=>p.kind)).size).toBe(4);
  expect(isMordorOrc(orcTemplate.id)).toBe(true);
  expect(isMordorOrc("orc-12")).toBe(false);
  for(const p of MORDOR_ORCS){
    expect(isMordorOrc(p.id)).toBe(true);
    expect(isMordorOrc("mordor-"+p.id)).toBe(true);
    expect(generateOrcAppearance(p.seed,p)).toEqual(p.appearance);
    const [min,max]=p.kind==="uruk"?[1.9,2.1]:p.kind==="mordor-orc"?[1.6,1.85]:[1.35,1.55];
    expect(p.appearance.height).toBeGreaterThanOrEqual(min);
    expect(p.appearance.height).toBeLessThanOrEqual(max);
    expect(MORDOR_ORCS.filter(o=>o.band===p.band&&o.camp===p.camp)).toHaveLength(4);
  }
});

test("actual camps have dry footing, volcano and water stay excluded",()=>{
  const camp=MORDOR_ORCS[0].camp;
  const distance=({x,z}:typeof camp)=>Math.hypot(x-MOUNT_DOOM.x,z-MOUNT_DOOM.z);
  const camps=new Set(MORDOR_ORCS.map(p=>p.camp));
  expect(camps.size).toBe(3);
  expect(terrain(camp.x,camp.z)).toBeLessThan(400);
  expect(state.landmarks.find(m=>m.id==="mordor-orcs")?.position)
    .toEqual({...camp,y:terrain(camp.x,camp.z)});
  for(const site of camps){
    if(site!==camp)expect(distance(site)).toBeGreaterThan(distance(camp));
    // Cover the whole work area, including the anvil, with half-metre samples.
    let max=0,sum=0,count=0;
    for(let dx=-15;dx<=15;dx+=.5)for(let dz=-15;dz<=15;dz+=.5){
      const x=site.x+dx,z=site.z+dz,y=terrain(x,z);
      if(!isOrcWalkable(x,z,terrain)||y<=water(x,z)+.25)throw Error(`Unsafe camp at ${x},${z}`);
      const rise=(a:number,b:number)=>Math.abs(terrain(x+a,z+b)-y);
      const grade=Math.hypot(Math.max(rise(3,0),rise(-3,0)),Math.max(rise(0,3),rise(0,-3)))/3;
      const degrees=Math.atan(grade)*180/Math.PI;
      max=Math.max(max,degrees);
      sum+=degrees;
      count++;
    }
    if(site===camp){
      expect(max).toBeLessThan(6);
      expect(sum/count).toBeLessThan(3);
    }
  }
  const {x,z}=MOUNT_DOOM;
  expect(isInsideMordor(x,z)).toBe(true);
  expect(isInsideMordor(3190,2550)).toBe(false);
  expect(isInCaldera(x+210,z)).toBe(true);
  expect(isOrcWalkable(x,z,()=>958)).toBe(false);
  expect(isInCaldera(x+420,z)).toBe(false);
  expect(isOrcWalkable(x+420,z,terrain)).toBe(false);
  expect(isOrcWalkable(6500,4600,terrain)).toBe(false);
  expect(isOrcWalkable(6500,4600,()=>45)).toBe(false);
  expect(isOrcWalkable(5100,3200,()=>0)).toBe(false);
  expect(isOrcWalkable(5100,3200,(x,z)=>.5*(x+z))).toBe(false);
  expect(isOrcWalkable(0,0,()=>100)).toBe(false);
});

test("one indexed skin per tier, shared material, facial controls and close labels",()=>{
  const rigs=MORDOR_ORCS.map(createOrcRig);
  for(const r of rigs){
    expect(r.skeleton.bones).toHaveLength(21);
    expect(r.bones.jaw.parent).toBe(r.bones.head);
    expect(r.nameplate.visible).toBe(false);
    r.setBlink(2);r.setJawOpen(1);
    expect(r.lod0.morphTargetInfluences![0]).toBe(1);
    expect(r.lod0.geometry.morphAttributes.position![0].array.some(v=>v<0)).toBe(true);
    expect(r.bones.jaw.rotation.x).toBeGreaterThan(0);
    r.setJawOpen(0);r.setBlink(0);
    const tiers=[r.lod0,r.lod1,r.lod2];
    for(const t of [0,1,2] as const){
      r.setLod(t);
      const m=tiers[t];
      expect(tiers.filter(o=>o.visible)).toEqual([m]);
      expect(m.skeleton).toBe(r.skeleton);
      expect(m.material).toBe(rigs[0].lod0.material);
      expect(Array.isArray(m.material)).toBe(false);
      const triangles=m.geometry.index!.count/3;
      expect(triangles).toBeGreaterThanOrEqual([3000,800,180][t]);
      expect(triangles).toBeLessThanOrEqual([5000,1200,300][t]);
      const {skinWeight,skinIndex,position,normal}=m.geometry.attributes;
      expect(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite)).toBe(true);
      expect(skinIndex.array.every(v=>v<21)).toBe(true);
      let error=0;
      for(let i=0;i<position.count;i++)error=Math.max(error,Math.abs(1-skinWeight.getX(i)-skinWeight.getY(i)));
      expect(error).toBeLessThan(1e-6);
      expect(skinWeight.array.some(v=>v>0&&v<1)).toBe(true);
      r.updateNameplate(4);expect(r.nameplate.visible).toBe(t===0);
      r.updateNameplate(7);expect(r.nameplate.visible).toBe(false);
    }
    r.dispose();r.dispose();
  }
});

let water:(x:number,z:number)=>number;
let terrain:(x:number,z:number)=>number;
let state:WorldState;
const roster=()=>state.objects.filter(o=>o.templateId===orcTemplate.id);

beforeAll(async()=>{
  const data=await loadIsland(n=>readFile("public"+islandFolder+n));
  installIsland(data);
  const hydrology=buildHydrology(data.water);
  water=(x,z)=>hydrology.level(x,z,state.biomeRules.waterLevel);
  terrain=(x,z)=>data.grid.elevation(x,z);
  const db=createMemoryStore(),world=openWorld(db);
  const library=new WorldLibrary(db,world);
  library.migrate();
  state=world.getState();
});

test("existing saves gain one persistent roster",()=>{
  const db=createMemoryStore(),world=openWorld(db);
  const library=new WorldLibrary(db,world);
  library.migrate();
  const starter=library.travel("starter-island",library.activeId);
  const old=structuredClone(state);
  old.objects=old.objects.filter(o=>o.templateId!==orcTemplate.id);
  old.templates=old.templates.filter(t=>t.id!==orcTemplate.id);
  old.landmarks=old.landmarks.filter(m=>m.id!=="mordor-orcs");
  const catalog=library.exportCatalog();
  catalog.worlds.find(w=>w.id==="middle-earth")!.payload=JSON.stringify(old);
  library.importCatalog(catalog);
  library.open("middle-earth");
  const migrated=library.preview("middle-earth");
  const firstLoad=world.getState().objects.filter(o=>o.templateId===orcTemplate.id);
  expect(old.objects.some(o=>o.props.hobbitIndex===0)).toBe(true);
  expect(migrated.objects.filter(o=>o.templateId!==orcTemplate.id)).toEqual(old.objects);
  const savedStarter=library.preview(starter.worldId!);
  expect(savedStarter.objects).toEqual(starter.objects);
  expect(savedStarter.templates).toEqual(starter.templates);
  expect(savedStarter.landmarks).toEqual(starter.landmarks);
  library.open(starter.worldId!);
  library.open("middle-earth");
  expect(world.getState().objects.filter(o=>o.templateId===orcTemplate.id)).toEqual(firstLoad);
  expect(migrated.objects.filter(o=>o.id.startsWith("mordor-orc-")).map(o=>o.id)).toEqual(MORDOR_ORCS.map(p=>"mordor-"+p.id));
  expect(migrated.objects.filter(o=>o.id.startsWith("field-orc-"))).toHaveLength(33);
  expect(migrated.landmarks.filter(m=>m.id==="mordor-orcs")).toHaveLength(1);
  expect(migrated.templates.filter(t=>t.id===orcTemplate.id)).toHaveLength(1);
});

function bandScene(band:number){
  const sim=new MordorOrcs(),origin=MORDOR_ORCS[band*4].camp;
  const members=roster().filter(o=>MORDOR_ORCS[Number(o.props.orcIndex)]?.band===band);
  expect(members).toHaveLength(4);
  sim.sync(members);
  const positions=members.map(o=>sim.root(o.id)!.position);
  const camera=new T.PerspectiveCamera(90,1,.1,200);
  const frame=(sun:number)=>sim.update(.1,sun,camera.position,terrain,camera,origin);
  return {sim,origin,positions,camera,frame};
}

test.each([0,1,2])("band %i patrols dry, walkable ground by day and night",band=>{
  for(const sun of [25,-15]){
    const {sim,origin,positions,camera,frame}=bandScene(band);
    // Follow overhead facing away so all four keep ticking without player reactions.
    camera.rotation.x=Math.PI/2;
    const reach=positions.map(()=>0);
    let spread=0;
    for(let step=0;step<6000;step++){
      camera.position.copy(positions[0]);
      camera.position.y=terrain(origin.x+camera.position.x,origin.z+camera.position.z)+30;
      frame(sun);
      for(const [i,p] of positions.entries()){
        const x=origin.x+p.x,z=origin.z+p.z;
        if(!isInsideMordor(x,z)||isInCaldera(x,z)||!isOrcWalkable(x,z,terrain)||
          p.y<=water(x,z)+.25||p.y!==terrain(x,z)||p.distanceTo(camera.position)>160)
          throw Error(`band ${band} member ${i} step ${step} sun ${sun}: ${x},${p.y},${z}`);
        reach[i]=Math.max(reach[i],Math.hypot(p.x,p.z));
        for(const other of positions)spread=Math.max(spread,p.distanceTo(other));
      }
    }
    if(sun<0){
      expect(spread).toBeLessThan(30);
      expect(Math.min(...reach)).toBeGreaterThan([100,500,350][band]);
    }else{
      // Daytime sentries and workers stay home while scouts and Uruks patrol.
      expect(spread).toBeLessThan(120);
      for(const [i,r] of reach.entries()){
        const p=MORDOR_ORCS[band*4+i];
        if(p.role==="patrol" || p.kind==="uruk")expect(r).toBeGreaterThan(50);
        else expect(r).toBeLessThan(8);
      }
    }
    sim.sync([]);
  }
},30000);

test("a smith backs away snarling and recovers from a bump and a blast",()=>{
  const smith=roster()[1],origin=smith.position,sim=new MordorOrcs();
  sim.sync([smith]);
  const root=sim.root(smith.id)!;
  const camera=new T.PerspectiveCamera(85,1,.1,200);
  const poses=vi.spyOn(OrcAnimator.prototype,"update");
  const hits=vi.spyOn(sim,"hit");
  function frame(z:number){
    camera.position.set(0,origin.y+1.6,z);
    sim.update(.1,20,camera.position,terrain,camera,origin);
    return poses.mock.lastCall![1].clip;
  }
  try{
    expect(frame(10)).toBe("look");
    expect(frame(3)).toBe("snarl");
    expect(root.position.z).toBeLessThan(0);
    expect(hits).not.toHaveBeenCalled();
    for(const kind of ["impact","blast"]){
      if(kind==="blast")sim.explode(origin,smith.id,origin);
      expect(frame(kind==="impact" ? .3 : 15)).toBe("stumble");
      expect(hits.mock.lastCall![1].kind).toBe(kind);
      expect(hits.mock.results.at(-1)!.value).toMatchObject({
        destroyed:false,damage:0,debris:[],body:{destructible:false,burning:false}
      });
      for(let i=0;i<29;i++)expect(frame(15)).toBe("stumble");
      for(let i=0;i<20;i++)frame(15);
      expect(frame(15)).toBe("forge");
    }
  }finally{
    poses.mockRestore();
    hits.mockRestore();
    sim.sync([]);
  }
});

test.each(["camp","patrol"])("%s view fits the orc budget",scene=>{
  const camp=scene==="camp";
  const {sim,origin,camera,positions,frame}=bandScene(camp?0:1);
  camera.position.set(0,terrain(origin.x,origin.z)+1.6,camp?15:-30);
  const sun=camp?25:-15;
  for(let i=0;i<(camp?10:400);i++)frame(sun);
  const center=positions.reduce((sum,p)=>sum.add(p),new T.Vector3()).multiplyScalar(.25);
  if(!camp)expect(Math.hypot(center.x,center.z)).toBeGreaterThan(40);
  camera.position.copy(center).add(new T.Vector3(0,1.6,camp?15:25));
  camera.lookAt(center);
  frame(sun);
  const view=measureView(sim.group,camera);
  console.log(scene,view);
  expect(sim.group.children.filter(o=>o.visible)).toHaveLength(4);
  expect(view.calls).toBeGreaterThanOrEqual(4);
  expect(view.calls).toBeLessThanOrEqual(MORDOR_ORC_BUDGET.calls);
  expect(view.triangles).toBeGreaterThan(0);
  expect(view.triangles).toBeLessThanOrEqual(MORDOR_ORC_BUDGET.triangles);
  sim.sync([]);
});

test.each([0,1,2])("band %i plants full-detail boots and keeps job props clear",band=>{
  for(const sun of [25,-15]){
    const {sim,origin,positions,camera,frame}=bandScene(band);
    camera.rotation.x=-Math.PI/2;
    const v=new T.Vector3();
    const soles=new Map<T.SkinnedMesh,number[]>();
    const gap=()=>{
      const x=origin.x+v.x,z=origin.z+v.z;
      return v.y-terrain(x,z);
    };
    for(let step=0;step<1200;step++){
      // Rotate the overhead view among all four, outside the reaction radius.
      const i=step%4;
      camera.position.copy(positions[i]);
      camera.position.y=terrain(origin.x+camera.position.x,origin.z+camera.position.z)+14;
      frame(sun);
      const root=sim.group.children[i];
      root.updateMatrixWorld(true);
      const mesh=root.getObjectByName(`orc-${band*4+i}-lod0`) as T.SkinnedMesh;
      if(!root.visible || !mesh.visible)throw Error("Expected full detail");
      let indices=soles.get(mesh);
      if(!indices){
        const {position}=mesh.geometry.attributes;
        indices=Array.from({length:position.count},(_,n)=>n).filter(n=>position.getY(n)<.003 &&
          mesh.skeleton.bones[mesh.geometry.attributes.skinIndex.getX(n)].name.startsWith("foot"));
        soles.set(mesh,indices);
      }
      let contact=Infinity;
      for(const n of indices){
        mesh.getVertexPosition(n,v).applyMatrix4(mesh.matrixWorld);
        contact=Math.min(contact,gap());
      }
      if(Math.abs(contact)>.02)throw Error(`${mesh.name} support gap ${contact} at step ${step}`);
      root.traverseVisible(obj=>{
        if(!(obj instanceof T.Mesh) || !obj.name.endsWith("-prop"))return;
        let bottom=Infinity;
        const attr=obj.geometry.attributes.position;
        for(let n=0;n<attr.count;n++){
          v.fromBufferAttribute(attr,n).applyMatrix4(obj.matrixWorld);
          bottom=Math.min(bottom,gap());
        }
        if(obj.name==="forge-prop")expect(Math.abs(bottom)).toBeLessThan(.01);
        else expect(bottom).toBeGreaterThan(0);
      });
    }
    sim.sync([]);
  }
});
